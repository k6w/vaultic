import { describe, expect, it } from 'vitest';
import { backupIsDue, filterAccounts, findDuplicates, normalizeOrigin } from './accounts';
import { DEFAULT_VAULT, migrateVault } from './constants';
import { detectVerificationCode, emailHtmlText } from './mail-codes';
import { createEncryptedBackup, readEncryptedBackup } from './backup';
import { nextFreshCodeAt } from './smart-copy';
import type { TwoFactorAccount } from './types';

const account = (id: string, changes: Partial<TwoFactorAccount> = {}): TwoFactorAccount => ({
  id, issuer: 'Vault', label: 'work@example.test', secret: 'JBSWY3DPEHPK3PXP',
  algorithm: 'SHA1', digits: 6, period: 30, createdAt: 1, updatedAt: 1, ...changes,
});

describe('smart copy', () => {
  it('waits only near the next rollover and honors the account period', () => {
    expect(nextFreshCodeAt(30, 26_999)).toBeUndefined();
    expect(nextFreshCodeAt(30, 27_000)).toBe(30_000);
    expect(nextFreshCodeAt(30, 30_000)).toBeUndefined();
    expect(nextFreshCodeAt(15, 44_999)).toBe(45_000);
    expect(nextFreshCodeAt(3, 2_500)).toBeUndefined();
  });
});

describe('inbox verification codes', () => {
  it('recognizes leading, trailing, and grouped codes with explicit context', () => {
    expect(detectVerificationCode('Security code: 032 811.')).toBe('032811');
    expect(detectVerificationCode('Use 693147 as your verification code.')).toBe('693147');
    expect(detectVerificationCode('Your one-time passcode is 7215-0198')).toBe('72150198');
    expect(detectVerificationCode('Your code is 0042.')).toBe('0042');
  });

  it('reads encoded codes from HTML without treating hidden markup as mail text', () => {
    const html = '<head><title>OTP: 900000</title></head><style>.x { content: "OTP: 800000" }</style>'
      + '<div>Verification code:&nbsp;<strong>&#48;03251</strong></div><img src="https://example.test/OTP-992222">';
    expect(detectVerificationCode(emailHtmlText(html))).toBe('003251');
  });

  it('ignores ambiguous codes, quoted mail, reference numbers, and dates', () => {
    expect(detectVerificationCode('Invoice 541812. Order number 402909.')).toBeNull();
    expect(detectVerificationCode('Security code: 2026-03-16')).toBeNull();
    expect(detectVerificationCode('OTP: 340841', 'Old OTP: 550493')).toBeNull();
    expect(detectVerificationCode('Hello\nOn Monday sender wrote:\nVerification code: 030505')).toBeNull();
    expect(detectVerificationCode('Verification code expires in 900000 seconds')).toBeNull();
  });
});

describe('vault organization', () => {
  it('combines pins, folders and tags in a single view', () => {
    const accounts = [
      account('a', { pinned: true, folderId: 'work', tags: ['infra'] }),
      account('b', { pinned: true, folderId: 'work' }),
      account('c', { folderId: 'work', tags: ['infra'] }),
      account('d', { pinned: true, folderId: 'personal', tags: ['infra'] }),
    ];
    expect(filterAccounts(accounts, { query: 'INFRA', folder: 'work', pinnedOnly: true }).map((item) => item.id)).toEqual(['a']);
  });

  it('groups matching setups and names, but never groups by blank labels alone', () => {
    const a = account('a');
    const b = account('b', { issuer: 'Another name', label: 'another' });
    const c = account('c', { issuer: 'vault', secret: 'MFRGGZDFMZTWQ2LK' });
    const d = account('d', { issuer: 'Vault', label: '', secret: 'AAAA' });
    const e = account('e', { issuer: 'Vault', label: '', secret: 'BBBB' });
    expect(findDuplicates([a, b, c, d, e]).map(({ accounts, reason }) => [accounts.map((item) => item.id), reason])).toEqual([
      [['a', 'b'], 'Matching setup'], [['a', 'c'], 'Matching service and account'],
    ]);
  });

  it('does not accept a credential-bearing URL as a linked site', () => {
    expect(normalizeOrigin('https://login.example.test:8443/path')).toBe('https://login.example.test:8443');
    expect(normalizeOrigin('https://person:token@login.example.test')).toBeNull();
    expect(normalizeOrigin('http://login.example.test')).toBeNull();
  });
});

describe('backup reminders', () => {
  it('keeps reminder pending when changes happened after the exported revision', () => {
    const vault = { ...DEFAULT_VAULT, accounts: [account('one')], accountRevision: 3, lastBackupAccountRevision: 2 };
    expect(backupIsDue(vault)).toBe(true);
    expect(backupIsDue({ ...vault, lastBackupAccountRevision: 3 })).toBe(false);
    expect(backupIsDue({ ...vault, settings: { ...vault.settings, backupReminders: false } })).toBe(false);
  });

  it('initializes reminders for older vaults using their available timestamps', () => {
    expect(backupIsDue(migrateVault({ accounts: [account('one')] }))).toBe(true);
    expect(backupIsDue(migrateVault({ accounts: [account('one')], settings: { ...DEFAULT_VAULT.settings, lastBackupAt: 2 } }))).toBe(false);
  });
});

it('round-trips saved views through an encrypted backup', async () => {
  const view = { id: 'test-view', name: 'Work pins', query: 'work', folder: 'all', pinnedOnly: true };
  const payload = { accounts: [account('one')], folders: [], savedViews: [view] };
  const encoded = await createEncryptedBackup(payload, 'fixture-backup-password', 1);
  expect(encoded).not.toContain(view.name);
  expect((await readEncryptedBackup(encoded, 'fixture-backup-password')).savedViews).toEqual([view]);
});
