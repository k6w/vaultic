import type { AccountViewFilter, SavedView, TwoFactorAccount, VaultData } from './types';

/** Pinned first, then manual order, then alphabetical by issuer. */
export function sortAccounts(accounts: TwoFactorAccount[]): TwoFactorAccount[] {
  return [...accounts].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    const ao = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
    const bo = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return a.issuer.localeCompare(b.issuer);
  });
}

/** Case-insensitive match over issuer, label, and tags. */
export function matchesQuery(a: TwoFactorAccount, q: string): boolean {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  return (
    a.issuer.toLowerCase().includes(query) ||
    a.label.toLowerCase().includes(query) ||
    (a.tags ?? []).some((t) => t.toLowerCase().includes(query))
  );
}

export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function matchesOrigin(account: TwoFactorAccount, origin: string | null): boolean {
  if (!origin) return false;
  return (account.origins ?? []).some((candidate) => candidate.toLowerCase() === origin.toLowerCase());
}

export const DEFAULT_ACCOUNT_FILTER: AccountViewFilter = { query: '', folder: 'all', pinnedOnly: false };

export function filterAccounts(
  accounts: TwoFactorAccount[],
  { query, folder, pinnedOnly }: AccountViewFilter
): TwoFactorAccount[] {
  return sortAccounts(accounts.filter((account) => {
    if (pinnedOnly && !account.pinned) return false;
    if (folder === 'none' && account.folderId) return false;
    if (folder !== 'all' && folder !== 'none' && account.folderId !== folder) return false;
    return matchesQuery(account, query);
  }));
}

export interface DuplicateGroup {
  accounts: TwoFactorAccount[];
  reason: 'Matching setup' | 'Matching service and account';
}

export function findDuplicates(accounts: TwoFactorAccount[]): DuplicateGroup[] {
  const identities = new Map<string, TwoFactorAccount[]>();
  const setups = new Map<string, TwoFactorAccount[]>();

  for (const account of accounts) {
    const issuer = account.issuer.trim().toLowerCase();
    const label = account.label.trim().toLowerCase();
    const secret = account.secret.replace(/[\s=-]/g, '').toUpperCase();
    if (issuer && label) add(identities, JSON.stringify([issuer, label]), account);
    if (secret) add(setups, JSON.stringify([secret, account.algorithm, account.digits, account.period]), account);
  }

  const groups = new Map<string, DuplicateGroup>();
  collect(setups, 'Matching setup');
  collect(identities, 'Matching service and account');
  return [...groups.values()];

  function add(map: Map<string, TwoFactorAccount[]>, key: string, account: TwoFactorAccount) {
    const group = map.get(key);
    if (group) group.push(account);
    else map.set(key, [account]);
  }

  function collect(map: Map<string, TwoFactorAccount[]>, reason: DuplicateGroup['reason']) {
    for (const group of map.values()) {
      if (group.length < 2) continue;
      const key = JSON.stringify(group.map((account) => account.id).sort());
      if (!groups.has(key)) groups.set(key, { accounts: group, reason });
    }
  }
}

export function backupIsDue(vault: VaultData): boolean {
  return vault.settings.backupReminders !== false
    && (vault.accounts.length > 0 || vault.mailAccounts.length > 0 || vault.folders.length > 0)
    && (vault.accountRevision ?? 0) > (vault.lastBackupAccountRevision ?? 0);
}

export function parseSavedView(value: unknown): SavedView | null {
  if (!value || typeof value !== 'object') return null;
  const { id, name, query, folder, pinnedOnly } = value as Partial<SavedView>;
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !name.trim() || name.trim().length > 60
    || typeof query !== 'string' || typeof folder !== 'string' || typeof pinnedOnly !== 'boolean') return null;
  return { id, name: name.trim(), query: query.trim(), folder, pinnedOnly };
}

export function mergeAccounts(current: TwoFactorAccount[], changes: TwoFactorAccount[]): TwoFactorAccount[] {
  const merged = new Map(current.map((account) => [account.id, account]));
  for (const account of changes) merged.set(account.id, account);
  return [...merged.values()];
}
