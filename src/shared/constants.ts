import type { UserSettings, VaultData } from './types';

export const STORAGE_KEY_VAULT = '2fa_vault';
export const STORAGE_KEY_SESSION = '2fa_session';
export const MAIL_API_BASE = 'https://api.mail.tm';
export const MAIL_SSE_BASE = 'https://mercure.mail.tm/.well-known/mercure';
export const PBKDF2_ITERATIONS = 600_000;
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_COOLDOWN_MS = 30_000;

export const DEFAULT_SETTINGS: UserSettings = {
  autoDetectQR: true,
  notifyNewMail: true,
  autoLockMinutes: 5,
  theme: 'dark',
  clipboardClearSeconds: 20,
  biometricUnlock: false,
  listDensity: 'comfortable',
  pageIntegrationEnabled: false,
  fieldSuggestions: true,
  blockRemoteMailContent: true,
  backupReminders: true,
};

export const DEFAULT_VAULT: VaultData = {
  schemaVersion: 2,
  accounts: [],
  mailAccounts: [],
  folders: [],
  settings: DEFAULT_SETTINGS,
  savedViews: [],
  accountRevision: 0,
  lastBackupAccountRevision: 0,
};

/**
 * Normalize a vault loaded from storage so older vaults gain new fields with
 * sensible defaults (folders array, widened settings). Non-destructive.
 */
export function migrateVault(vault: Partial<VaultData>): VaultData {
  const seenIds = new Set<string>();
  const accounts = (vault.accounts ?? []).map((account) => {
    if (seenIds.has(account.id)) return { ...account, id: crypto.randomUUID() };
    seenIds.add(account.id);
    return account;
  });
  const lastBackupAt = vault.settings?.lastBackupAt;
  const needsBackup = accounts.some((account) => !lastBackupAt || account.updatedAt > lastBackupAt);
  return {
    schemaVersion: 2,
    accounts,
    savedViews: vault.savedViews ?? [],
    accountRevision: vault.accountRevision ?? (needsBackup ? 1 : 0),
    lastBackupAccountRevision: vault.lastBackupAccountRevision ?? 0,
    mailAccounts: vault.mailAccounts ?? [],
    folders: vault.folders ?? [],
    settings: { ...DEFAULT_SETTINGS, ...(vault.settings ?? {}) },
  };
}
