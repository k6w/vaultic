import browser from 'webextension-polyfill';
import {
  unlock,
  lock,
  isLocked,
  getVault,
  saveVault,
  initVault,
  setCurrentPassword,
  resetAutoLockAlarm,
} from './lock-manager';
import { isVaultInitialized, clearVault } from '@shared/storage';
import { encrypt, decrypt } from '@shared/crypto';
import { readEncryptedVault, writeEncryptedVault } from '@shared/storage';
import { findDuplicates, mergeAccounts, normalizeOrigin, parseSavedView } from '@shared/accounts';
import { invalidateFieldPickers } from './page-integration';
import { listFieldSuggestions, useFieldSuggestion } from './field-suggestions';
import { normalizeSenderDomain } from '@shared/field-suggestions';
import { nextFreshCodeAt } from '@shared/smart-copy';
import { generateTOTP } from '@shared/totp';
import { MailTmClient } from '@shared/mail-api';
import type { BackgroundMessage, MailAccount, VaultData } from '@shared/types';
import { v4 as uuidv4 } from 'uuid';
import { disableBiometric } from '@shared/biometric';

/**
 * Ensures a mail account has a valid token. If not, refreshes it.
 * Returns the token and updates the vault if needed.
 */
async function ensureMailToken(mailAccount: MailAccount): Promise<string> {
  if (mailAccount.token) {
    return mailAccount.token;
  }

  // Refresh the token
  const token = await MailTmClient.getToken(mailAccount.address, mailAccount.password);

  // Update the token in vault
  const vault = getVault();
  if (vault) {
    const idx = vault.mailAccounts.findIndex((a) => a.id === mailAccount.id);
    if (idx !== -1) {
      vault.mailAccounts[idx] = { ...vault.mailAccounts[idx], token };
      await saveVault(vault);
    }
  }

  return token;
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

const CONTENT_SCRIPT_MESSAGES = new Set<BackgroundMessage['type']>([
  'GET_SETTINGS',
  'QR_DETECTED',
  'LIST_FIELD_SUGGESTIONS',
  'USE_FIELD_SUGGESTION',
]);

const MUTATING_MESSAGES = new Set<BackgroundMessage['type']>([
  'INIT_VAULT', 'SAVE_VAULT', 'ADD_ACCOUNT', 'UPDATE_ACCOUNT', 'DELETE_ACCOUNT',
  'REORDER_ACCOUNTS', 'BULK_UPDATE_ACCOUNTS', 'BULK_DELETE_ACCOUNTS', 'ADD_FOLDER',
  'UPDATE_FOLDER', 'DELETE_FOLDER', 'MAIL_CREATE_ACCOUNT', 'MAIL_DELETE_ACCOUNT',
  'MAIL_DELETE_MESSAGE', 'UPDATE_SETTINGS', 'CHANGE_PASSWORD', 'CLEAR_ALL_DATA',
  'IMPORT_ACCOUNTS', 'QR_DETECTED',
  'IMPORT_BACKUP_DATA', 'DELETE_DUPLICATE_ACCOUNT', 'SET_ACCOUNT_SITE',
  'SAVE_ACCOUNT_VIEW', 'DELETE_ACCOUNT_VIEW', 'MARK_BACKUP_COMPLETE',
  'MAIL_MARK_SEEN', 'SET_INBOX_SITE',
]);

let mutationQueue: Promise<unknown> = Promise.resolve();

function isBackgroundMessage(value: unknown): value is BackgroundMessage {
  return !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
}

export async function handleMessage(message: unknown, sender: unknown): Promise<unknown> {
  if (!isBackgroundMessage(message)) return { error: 'Invalid message' };

  const source = sender as browser.Runtime.MessageSender | undefined;
  if (source?.id && source.id !== browser.runtime.id) return { error: 'Unauthorized sender' };
  // The manager can also open in a regular tab, so tab presence alone does not identify a content script.
  const isExtensionPage = source?.url?.startsWith(browser.runtime.getURL('/')) ?? false;
  if (source?.tab && !isExtensionPage && !CONTENT_SCRIPT_MESSAGES.has(message.type)) {
    return { error: 'This action is not available from a web page' };
  }
  if ((!source?.tab || isExtensionPage) && !['GET_LOCK_STATUS', 'IS_VAULT_INITIALIZED', 'UNLOCK'].includes(message.type)) {
    resetAutoLockAlarm();
  }

  if (MUTATING_MESSAGES.has(message.type)) {
    const operation = mutationQueue.then(() => handleMessageInternal(message, sender));
    mutationQueue = operation.catch(() => undefined);
    return operation;
  }
  return handleMessageInternal(message, sender);
}

async function handleMessageInternal(
  message: BackgroundMessage,
  sender: unknown,
): Promise<unknown> {
  switch (message.type) {
    case 'LIST_FIELD_SUGGESTIONS':
      return listFieldSuggestions(message.kind, message.recipients, message.digits, message.maxDigits, sender as browser.Runtime.MessageSender | undefined);

    case 'USE_FIELD_SUGGESTION':
      return useFieldSuggestion(message.sessionId, message.choiceId, sender as browser.Runtime.MessageSender | undefined);

    case 'SET_INBOX_SITE': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      const origin = typeof message.origin === 'string' ? normalizeOrigin(message.origin.trim()) : null;
      if (!origin) return { error: 'Enter an HTTPS site' };
      const senderDomain = normalizeSenderDomain(message.senderDomain ?? new URL(origin).hostname);
      if (message.linked && !senderDomain) return { error: 'Enter a sender domain without a path' };
      const account = vault.mailAccounts.find((item) => item.id === message.accountId);
      if (!account) return { error: 'Inbox not found' };
      await saveVault((current) => ({
        ...current,
        mailAccounts: current.mailAccounts.map((item) => {
          if (item.id !== account.id) return item;
          const sites = (item.sites ?? []).filter((site) => site.origin !== origin);
          if (message.linked && senderDomain) sites.push({ origin, senderDomain });
          return { ...item, sites };
        }),
      }));
      void invalidateFieldPickers();
      return { success: true };
    }

    case 'GET_LOCK_STATUS': {
      return { locked: isLocked() };
    }

    case 'IS_VAULT_INITIALIZED': {
      const initialized = await isVaultInitialized();
      return { initialized };
    }

    case 'UNLOCK': {
      const result = await unlock(message.password);
      return result;
    }

    case 'LOCK': {
      lock();
      return { success: true };
    }

    case 'INIT_VAULT': {
      await initVault(message.password);
      return { success: true };
    }

    case 'GET_VAULT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      return { vault: getVault() };
    }

    case 'SAVE_VAULT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      await saveVault(message.data);
      return { success: true };
    }

    case 'ADD_ACCOUNT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const updatedVault: VaultData = {
        ...vault,
        accounts: [...vault.accounts, message.account],
      };
      await saveVault(updatedVault);
      return { success: true };
    }

    case 'UPDATE_ACCOUNT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const updatedAccounts = vault.accounts.map((a) =>
        a.id === message.account.id ? message.account : a,
      );
      await saveVault({ ...vault, accounts: updatedAccounts });
      return { success: true };
    }

    case 'DELETE_ACCOUNT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const filteredAccounts = vault.accounts.filter((a) => a.id !== message.accountId);
      await saveVault({ ...vault, accounts: filteredAccounts });
      return { success: true };
    }

    case 'REORDER_ACCOUNTS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const orderMap = new Map(message.orderedIds.map((id, i) => [id, i]));
      const reordered = vault.accounts.map((a) => ({
        ...a,
        sortOrder: orderMap.has(a.id) ? orderMap.get(a.id)! : a.sortOrder,
      }));
      await saveVault({ ...vault, accounts: reordered });
      return { success: true };
    }

    case 'BULK_UPDATE_ACCOUNTS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const byId = new Map(message.accounts.map((a) => [a.id, a]));
      const updated = vault.accounts.map((a) => byId.get(a.id) ?? a);
      await saveVault({ ...vault, accounts: updated });
      return { success: true };
    }

    case 'BULK_DELETE_ACCOUNTS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const remove = new Set(message.accountIds);
      await saveVault({
        ...vault,
        accounts: vault.accounts.filter((a) => !remove.has(a.id)),
      });
      return { success: true };
    }

    case 'ADD_FOLDER': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      await saveVault({ ...vault, folders: [...vault.folders, message.folder] });
      return { success: true };
    }

    case 'UPDATE_FOLDER': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const folders = vault.folders.map((f) =>
        f.id === message.folder.id ? message.folder : f,
      );
      await saveVault({ ...vault, folders });
      return { success: true };
    }

    case 'DELETE_FOLDER': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      // Remove the folder and unassign any accounts that referenced it.
      const folders = vault.folders.filter((f) => f.id !== message.folderId);
      const accounts = vault.accounts.map((a) =>
        a.folderId === message.folderId ? { ...a, folderId: undefined } : a,
      );
      await saveVault({ ...vault, folders, accounts });
      return { success: true };
    }

    case 'SET_ACCOUNT_SITE': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      const origin = normalizeOrigin(message.origin.trim());
      if (!origin) return { error: 'Enter an HTTPS site' };
      const account = vault.accounts.find((item) => item.id === message.accountId);
      if (!account) return { error: 'Account not found' };
      const existing = (account.origins ?? []).filter((item) => item.toLowerCase() !== origin);
      const origins = message.linked ? [...existing, origin] : existing;
      if (JSON.stringify(origins) !== JSON.stringify(account.origins ?? [])) {
        const updated = { ...account, origins, updatedAt: Date.now() };
        await saveVault({ ...vault, accounts: vault.accounts.map((item) => item.id === account.id ? updated : item) });
      }
      return { success: true };
    }

    case 'DELETE_DUPLICATE_ACCOUNT': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      const account = vault.accounts.find((item) => item.id === message.accountId);
      const duplicate = account && account.updatedAt === message.updatedAt
        && findDuplicates(vault.accounts).some((group) => group.accounts.some((item) => item.id === account.id));
      if (!duplicate) return { error: 'This account changed or is no longer a duplicate. Review the list again.' };
      await saveVault({ ...vault, accounts: vault.accounts.filter((item) => item.id !== message.accountId) });
      return { success: true };
    }

    case 'SAVE_ACCOUNT_VIEW': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      const view = parseSavedView(message.view);
      if (!view) return { error: 'Enter a name of up to 60 characters and choose a valid filter' };
      const views = vault.savedViews ?? [];
      if (views.some((item) => item.id !== view.id && item.name.toLowerCase() === view.name.toLowerCase())) {
        return { error: 'A view with this name already exists' };
      }
      const updated = views.some((item) => item.id === view.id)
        ? views.map((item) => item.id === view.id ? view : item)
        : [...views, view];
      await saveVault({ ...vault, savedViews: updated });
      return { success: true };
    }

    case 'DELETE_ACCOUNT_VIEW': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      const savedViews = (vault.savedViews ?? []).filter((view) => view.id !== message.viewId);
      await saveVault({ ...vault, savedViews });
      return { success: true };
    }

    case 'MARK_BACKUP_COMPLETE': {
      const vault = getVault();
      if (!vault) return { error: 'Vault is locked' };
      if (!Number.isSafeInteger(message.accountRevision) || message.accountRevision < 0
        || message.accountRevision > (vault.accountRevision ?? 0) || !Number.isFinite(message.exportedAt)) {
        return { error: 'Invalid backup snapshot' };
      }
      await saveVault({
        ...vault,
        lastBackupAccountRevision: Math.max(vault.lastBackupAccountRevision ?? 0, message.accountRevision),
        settings: { ...vault.settings, lastBackupAt: Math.max(vault.settings.lastBackupAt ?? 0, message.exportedAt) },
      });
      return { success: true };
    }

    case 'GENERATE_TOTP': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const account = vault.accounts.find((a) => a.id === message.accountId);
      if (!account) {
        return { error: 'Account not found' };
      }
      const timestamp = Date.now();
      const waitUntil = message.waitForFresh ? nextFreshCodeAt(account.period, timestamp) : undefined;
      try {
        return waitUntil ? { waitUntil } : { code: generateTOTP(account, timestamp) };
      } catch {
        return { error: 'Unable to generate a code for this account' };
      }
    }

    case 'MAIL_GET_DOMAINS': {
      try {
        const domains = await MailTmClient.getDomains();
        return { domains };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_CREATE_ACCOUNT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        const apiAccount = await MailTmClient.createAccount(message.address, message.password);
        const token = await MailTmClient.getToken(message.address, message.password);

        const mailAccount: MailAccount = {
          id: apiAccount.id,
          address: apiAccount.address,
          password: message.password,
          token,
          createdAt: Date.now(),
        };

        const vault = getVault()!;
        await saveVault({
          ...vault,
          mailAccounts: [...vault.mailAccounts, mailAccount],
        });

        return { account: mailAccount };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_DELETE_ACCOUNT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        const vault = getVault()!;
        const mailAccount = vault.mailAccounts.find((a) => a.id === message.accountId);
        if (!mailAccount) {
          return { error: 'Mail account not found' };
        }

        const token = await ensureMailToken(mailAccount);
        await MailTmClient.deleteAccount(token, mailAccount.id);

        const updatedMailAccounts = vault.mailAccounts.filter((a) => a.id !== message.accountId);
        await saveVault({ ...vault, mailAccounts: updatedMailAccounts });

        return { success: true };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_GET_MESSAGES': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        const vault = getVault()!;
        const mailAccount = vault.mailAccounts.find((a) => a.id === message.accountId);
        if (!mailAccount) {
          return { error: 'Mail account not found' };
        }

        const token = await ensureMailToken(mailAccount);
        const result = await MailTmClient.getMessages(token, message.page);

        return { messages: result.messages, total: result.total };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_GET_MESSAGE': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        const vault = getVault()!;
        const mailAccount = vault.mailAccounts.find((a) => a.id === message.accountId);
        if (!mailAccount) {
          return { error: 'Mail account not found' };
        }

        const token = await ensureMailToken(mailAccount);
        const mailMessage = await MailTmClient.getMessage(token, message.messageId);

        return { message: mailMessage };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_DELETE_MESSAGE': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        const vault = getVault()!;
        const mailAccount = vault.mailAccounts.find((a) => a.id === message.accountId);
        if (!mailAccount) {
          return { error: 'Mail account not found' };
        }

        const token = await ensureMailToken(mailAccount);
        await MailTmClient.deleteMessage(token, message.messageId);

        return { success: true };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'MAIL_MARK_SEEN': {
      if (isLocked()) return { error: 'Vault is locked' };
      const vault = getVault()!;
      const current = vault.mailAccounts.find((account) => account.id === message.accountId);
      if (current?.lastSeenMessageId === message.messageId && !current?.unreadCount) {
        return { success: true };
      }
      const mailAccounts = vault.mailAccounts.map((account) =>
        account.id === message.accountId
          ? { ...account, lastSeenMessageId: message.messageId, unreadCount: 0 }
          : account,
      );
      await saveVault({ ...vault, mailAccounts });
      const unread = mailAccounts.reduce((total, account) => total + (account.unreadCount ?? 0), 0);
      await chrome.action.setBadgeText({ text: unread ? String(Math.min(unread, 99)) : '' });
      return { success: true };
    }

    case 'MAIL_DOWNLOAD_ATTACHMENT': {
      if (isLocked()) return { error: 'Vault is locked' };
      try {
        const account = getVault()!.mailAccounts.find((item) => item.id === message.accountId);
        if (!account) return { error: 'Mail account not found' };
        const token = await ensureMailToken(account);
        const detail = await MailTmClient.getMessage(token, message.messageId);
        const attachment = detail.attachments.find((item) => item.id === message.attachmentId);
        if (!attachment) return { error: 'Attachment not found' };
        const data = await MailTmClient.downloadAttachment(token, attachment.downloadUrl);
        return {
          data: bufferToBase64(data),
          filename: attachment.filename,
          contentType: attachment.contentType || 'application/octet-stream',
        };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'GET_SETTINGS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      return { settings: getVault()?.settings };
    }

    case 'UPDATE_SETTINGS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const updatedSettings = { ...vault.settings, ...message.settings };
      await saveVault({ ...vault, settings: updatedSettings });
      // If autoLockMinutes changed, reset the alarm
      if (message.settings.fieldSuggestions === false) void invalidateFieldPickers();
      if (message.settings.autoLockMinutes !== undefined) {
        resetAutoLockAlarm();
      }
      return { success: true };
    }

    case 'CHANGE_PASSWORD': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      try {
        // Verify current password by reading and decrypting vault
        const encryptedVault = await readEncryptedVault();
        if (!encryptedVault) {
          return { error: 'No vault found' };
        }

        // Decrypt with current password to verify
        await decrypt(encryptedVault, message.currentPassword);

        // Re-encrypt with new password
        const vault = getVault()!;
        const updatedVault = {
          ...vault,
          settings: { ...vault.settings, biometricUnlock: false },
        };
        const newEncrypted = await encrypt(JSON.stringify(updatedVault), message.newPassword);
        await writeEncryptedVault(newEncrypted);

        // Update cached password
        setCurrentPassword(message.newPassword);
        await disableBiometric();
        await saveVault(updatedVault);

        return { success: true };
      } catch {
        return { error: 'Current password is incorrect' };
      }
    }

    case 'VERIFY_PASSWORD': {
      try {
        const encryptedVault = await readEncryptedVault();
        if (!encryptedVault) return { valid: false };
        await decrypt(encryptedVault, message.password);
        return { valid: true };
      } catch {
        return { valid: false };
      }
    }

    case 'CLEAR_ALL_DATA': {
      await clearVault();
      await disableBiometric();
      lock();
      return { success: true };
    }

    case 'EXPORT_VAULT': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      return { vault: getVault() };
    }

    case 'IMPORT_ACCOUNTS': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const mergedAccounts = mergeAccounts(vault.accounts, message.accounts);
      await saveVault({ ...vault, accounts: mergedAccounts });
      return { success: true };
    }

    case 'IMPORT_BACKUP_DATA': {
      if (isLocked()) return { error: 'Vault is locked' };
      const vault = getVault()!;
      const folderIds = new Set(vault.folders.map((folder) => folder.id));
      const mailIds = new Set(vault.mailAccounts.map((account) => account.id));
      const savedViews = [...(vault.savedViews ?? [])];
      for (const candidate of message.savedViews ?? []) {
        const view = parseSavedView(candidate);
        if (view && !savedViews.some((item) => item.id === view.id || item.name.toLowerCase() === view.name.toLowerCase())) {
          savedViews.push(view);
        }
      }
      await saveVault({
        ...vault,
        accounts: mergeAccounts(vault.accounts, message.accounts ?? []),
        folders: [...vault.folders, ...message.folders.filter((folder) => !folderIds.has(folder.id))],
        savedViews,
        mailAccounts: [
          ...vault.mailAccounts,
          ...message.mailAccounts.filter((account) => !mailIds.has(account.id)),
        ],
        settings: {
          ...vault.settings,
          ...(message.settings ?? {}),
          lastBackupAt: vault.settings.lastBackupAt,
          biometricUnlock: false,
        },
      });
      return { success: true };
    }

    case 'SCAN_PAGE_QR': {
      try {
        await browser.tabs.sendMessage(message.tabId, { type: 'SCAN_PAGE_QR' });
        return { success: true };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }

    case 'QR_DETECTED': {
      if (isLocked()) {
        return { error: 'Vault is locked' };
      }
      const vault = getVault()!;
      const now = Date.now();
      const newAccount = {
        id: uuidv4(),
        issuer: message.account.issuer || '',
        label: message.account.label || '',
        secret: message.account.secret || '',
        algorithm: message.account.algorithm || 'SHA1',
        digits: message.account.digits || 6,
        period: message.account.period || 30,
        icon: message.account.icon,
        createdAt: now,
        updatedAt: now,
      } as const;

      await saveVault({
        ...vault,
        accounts: [...vault.accounts, newAccount],
      });

      return { success: true, account: newAccount };
    }

    default: {
      return { error: `Unknown message type: ${(message as { type: string }).type}` };
    }
  }
}
