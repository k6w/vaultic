import { matchesOrigin, normalizeOrigin, sortAccounts } from './accounts';
import type { InboxSite, MailAccount, MailMessage, TwoFactorAccount } from './types';

export const EMAIL_CODE_MAX_AGE = 10 * 60_000;

export function normalizeRecipient(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 254) return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s<>@,]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(normalized) ? normalized : null;
}

export function normalizeSenderDomain(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 253) return null;
  const text = value.trim();
  if (/[\s/:@?#*]/.test(text)) return null;
  try {
    const domain = new URL('https://' + text).hostname;
    return /^[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(domain) ? domain : null;
  } catch {
    return null;
  }
}

export function sitePermissionPattern(value: string): string | null {
  const origin = normalizeOrigin(value);
  return origin ? 'https://' + new URL(origin).hostname + '/*' : null;
}

export function linkedAuthenticators(
  accounts: TwoFactorAccount[],
  origin: string,
  recipients: string[],
  digits?: number
): TwoFactorAccount[] {
  return sortAccounts(accounts.filter((account) => matchesOrigin(account, origin) && (!digits || digits === account.digits)))
    .sort((a, b) => Number(recipients.includes(b.label.trim().toLowerCase())) - Number(recipients.includes(a.label.trim().toLowerCase())));
}

export function inboxSite(account: MailAccount, origin: string): InboxSite | undefined {
  return account.sites?.find((site) => site.origin === origin);
}

export function linkedInboxes(inboxes: MailAccount[], origin: string, recipients: string[]): MailAccount[] {
  return inboxes.filter((account) => inboxSite(account, origin)
    && (!recipients.length || recipients.includes(account.address.trim().toLowerCase())));
}

export function eligibleMail(
  message: Pick<MailMessage, 'from' | 'to' | 'createdAt' | 'isDeleted'>,
  account: MailAccount,
  site: InboxSite,
  now = Date.now()
): boolean {
  const timestamp = Date.parse(message.createdAt);
  const from = normalizeRecipient(message.from?.address);
  const address = normalizeRecipient(account.address);
  return !message.isDeleted && Number.isFinite(timestamp) && timestamp <= now + 30_000
    && now - timestamp < EMAIL_CODE_MAX_AGE
    && !!from && from.split('@')[1] === site.senderDomain
    && !!address && (message.to ?? []).some((recipient) => normalizeRecipient(recipient.address) === address);
}
