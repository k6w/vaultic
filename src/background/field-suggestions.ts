import browser from 'webextension-polyfill';
import { getVault, getVaultEpoch, onVaultLock } from './lock-manager';
import { MAIL_API_BASE } from '@shared/constants';
import { eligibleMail, EMAIL_CODE_MAX_AGE, inboxSite, linkedAuthenticators, linkedInboxes, normalizeRecipient, sitePermissionPattern } from '@shared/field-suggestions';
import { detectVerificationCode, emailHtmlText } from '@shared/mail-codes';
import { generateTOTP } from '@shared/totp';
import { MailAuthenticationError, MailTmClient } from '@shared/mail-api';
import { matchesOrigin } from '@shared/accounts';
import type { FieldSuggestion, InboxSite, MailAccount } from '@shared/types';

const SESSION_MS = 90_000;
const CACHE_MS = 8000;
const MAX_RECORDS = 72;

type Sender = browser.Runtime.MessageSender & { origin?: string; documentId?: string };
type Context = { tabId: number; origin: string; url: string; documentId?: string };
type EmailCode = { code: string; date: number };
type Choice =
  | { kind: 'authenticator'; accountId: string }
  | ({ kind: 'email'; accountId: string; senderDomain: string } & EmailCode);
type Session = Context & { epoch: number; expires: number; choices: Map<string, Choice> };
type Cache = { expires: number; result: Promise<EmailCode[]> };

const sessions = new Map<string, Session>();
const mailCache = new Map<string, Cache>();
onVaultLock(() => { sessions.clear(); mailCache.clear(); });

function prune<T extends { expires: number }>(map: Map<string, T>) {
  for (const [id, value] of map) {
    if (value.expires <= Date.now()) map.delete(id);
  }
  while (map.size >= MAX_RECORDS) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

async function authorizedContext(sender: Sender | undefined): Promise<Context | null> {
  if (!sender || sender.id !== browser.runtime.id || sender.frameId !== 0 || !sender.url
    || sender.tab?.id === undefined || sender.tab.active === false) return null;
  try {
    const parsed = new URL(sender.url);
    if (parsed.protocol !== 'https:' || parsed.hostname === new URL(MAIL_API_BASE).hostname
      || (sender.origin && sender.origin !== parsed.origin)) return null;
    const pattern = sitePermissionPattern(parsed.origin);
    if (!pattern || !(await browser.permissions.contains({ origins: [pattern] }))) return null;
    return { tabId: sender.tab.id, origin: parsed.origin, url: sender.url, documentId: sender.documentId };
  } catch {
    return null;
  }
}

function sameDocument(a: Context, b: Context): boolean {
  return a.tabId === b.tabId && a.origin === b.origin && a.url === b.url && a.documentId === b.documentId;
}

async function readRecentCodes(account: MailAccount, site: InboxSite): Promise<EmailCode[]> {
  const signal = AbortSignal.timeout(4500);
  try {
    let token = account.token ?? await MailTmClient.getToken(account.address, account.password, signal);
    const getMessages = () => MailTmClient.getMessages(token, 1, signal);
    const { messages } = await getMessages().catch(async (error: unknown) => {
      if (!(error instanceof MailAuthenticationError) || !account.token) throw error;
      token = await MailTmClient.getToken(account.address, account.password, signal);
      return getMessages();
    });
    const candidates = messages
      .filter((message) => eligibleMail(message, account, site))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 6);
    const results: EmailCode[] = [];
    let fetchedBodies = 0;
    for (const message of candidates) {
      let code = detectVerificationCode(message.subject ?? '', message.intro ?? '', (message.subject ?? '') + '\n' + (message.intro ?? ''));
      if (!code && fetchedBodies++ < 3) {
        try {
          const detail = await MailTmClient.getMessage(token, message.id, signal);
          if (!eligibleMail(detail, account, site)) continue;
          code = detectVerificationCode(detail.subject ?? '', detail.text ?? '', ...(detail.html ?? []).slice(0, 2).map(emailHtmlText));
        } catch {
          continue;
        }
      }
      if (code && !results.some((result) => result.code === code)) {
        results.push({ code, date: Date.parse(message.createdAt) });
      }
    }
    return results;
  } catch {
    return [];
  }
}

function recentCodes(account: MailAccount, site: InboxSite, epoch: number): Promise<EmailCode[]> {
  const key = JSON.stringify([epoch, account.id, account.address, site.origin, site.senderDomain]);
  const existing = mailCache.get(key);
  if (existing && existing.expires > Date.now()) return existing.result;
  prune(mailCache);
  const result = readRecentCodes(account, site);
  mailCache.set(key, { expires: Date.now() + CACHE_MS, result });
  return result;
}

export async function listFieldSuggestions(
  kind: 'authenticator' | 'email',
  hints: unknown,
  digits: unknown,
  maxDigits: unknown,
  sender: Sender | undefined
): Promise<{ sessionId?: string; suggestions: FieldSuggestion[]; retryEmail?: boolean }> {
  const empty = { suggestions: [] };
  const epoch = getVaultEpoch();
  const context = await authorizedContext(sender);
  const vault = getVault();
  if (!context || !vault || vault.settings.fieldSuggestions === false || epoch !== getVaultEpoch()) return empty;

  const recipients = Array.isArray(hints) ? [...new Set(hints.slice(0, 6).map(normalizeRecipient)
    .filter((address): address is string => !!address))] : [];
  const length = typeof digits === 'number' && Number.isInteger(digits) && digits >= 4 && digits <= 8 ? digits : undefined;
  const maximum = typeof maxDigits === 'number' && Number.isInteger(maxDigits) && maxDigits >= 4 ? maxDigits : 8;
  let retryEmail = false;
  const choices = new Map<string, Choice>();
  const suggestions: FieldSuggestion[] = [];

  function add(choice: Choice, title: string, subtitle?: string) {
    const id = String(choices.size);
    choices.set(id, choice);
    suggestions.push({ id, kind: choice.kind, title, subtitle });
  }

  if (kind === 'authenticator') {
    for (const account of linkedAuthenticators(vault.accounts, context.origin, recipients, length).filter((item) => item.digits <= maximum).slice(0, 30)) {
      add({ kind, accountId: account.id }, 'Use ' + (account.issuer || 'authenticator') + ' code', account.label || undefined);
    }
  } else if (kind === 'email') {
    const linked = linkedInboxes(vault.mailAccounts, context.origin, recipients);
    retryEmail = linked.length > 0;
    const promises = linked.map(async (inbox) => {
      const site = inboxSite(inbox, context.origin);
      return site ? { inbox, site, codes: await recentCodes(inbox, site, epoch) } : null;
    });
    const results = await Promise.all(promises);
    // Vault state, links and grants can change while mail is being fetched.
    const rechecked = await authorizedContext(sender);
    const currentVault = getVault();
    if (!rechecked || !currentVault || currentVault.settings.fieldSuggestions === false || epoch !== getVaultEpoch()) return empty;
    for (const result of results) {
      if (!result) continue;
      const { inbox, site, codes } = result;
      const current = currentVault.mailAccounts.find((account) => account.id === inbox.id);
      if (!current || current.address !== inbox.address || inboxSite(current, context.origin)?.senderDomain !== site.senderDomain) continue;
      for (const code of codes.filter((item) => (!length || item.code.length === length) && item.code.length <= maximum
        && Date.now() - item.date < EMAIL_CODE_MAX_AGE).slice(0, 4)) {
        const minutes = Math.max(0, Math.floor((Date.now() - code.date) / 60_000));
        add({ kind, accountId: inbox.id, senderDomain: site.senderDomain, ...code }, 'Use email code',
          inbox.address + ' · ' + site.senderDomain + (minutes ? ' · ' + minutes + 'm' : ' · just now'));
      }
    }
  }

  if (!suggestions.length) return { ...empty, retryEmail };
  prune(sessions);
  const sessionId = crypto.randomUUID();
  sessions.set(sessionId, { ...context, epoch, expires: Date.now() + SESSION_MS, choices });
  return { sessionId, suggestions };
}

export async function useFieldSuggestion(
  sessionId: unknown,
  choiceId: unknown,
  sender: Sender | undefined
): Promise<{ code?: string; error?: string }> {
  const unavailable = { error: 'Suggestion unavailable. Focus the field again.' };
  if (typeof sessionId !== 'string' || typeof choiceId !== 'string') return unavailable;
  const session = sessions.get(sessionId);
  const choice = session?.choices.get(choiceId);
  if (!session || !choice || session.expires <= Date.now() || session.epoch !== getVaultEpoch()) return unavailable;
  const context = await authorizedContext(sender);
  const vault = getVault();
  if (!context || !sameDocument(session, context) || !vault || vault.settings.fieldSuggestions === false
    || session.epoch !== getVaultEpoch() || sessions.get(sessionId) !== session) return unavailable;
  sessions.delete(sessionId);

  if (choice.kind === 'authenticator') {
    const account = vault.accounts.find((item) => item.id === choice.accountId && matchesOrigin(item, context.origin));
    if (!account) return unavailable;
    try {
      return { code: generateTOTP(account) };
    } catch {
      return unavailable;
    }
  }
  const account = vault.mailAccounts.find((item) => item.id === choice.accountId);
  if (!account || inboxSite(account, context.origin)?.senderDomain !== choice.senderDomain
    || Date.now() - choice.date >= EMAIL_CODE_MAX_AGE) return unavailable;
  return { code: choice.code };
}
