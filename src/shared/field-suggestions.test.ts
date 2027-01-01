import { describe, expect, it } from 'vitest';
import { eligibleMail, EMAIL_CODE_MAX_AGE, linkedAuthenticators, linkedInboxes, normalizeRecipient, normalizeSenderDomain, sitePermissionPattern } from './field-suggestions';
import type { MailAccount, TwoFactorAccount } from './types';

const site = 'https://login.example.test';
const time = Date.UTC(2027, 0, 1, 12, 0);
const address = 'work@inbox.example.test';
const inbox: MailAccount = {
  id: 'mail', address, password: 'fixture', createdAt: time,
  sites: [{ origin: site, senderDomain: 'mailer.example.test' }],
};

const mail = {
  from: { name: 'Log in', address: 'signin@mailer.example.test' },
  to: [{ name: '', address }],
  createdAt: new Date(time - 5000).toISOString(),
  isDeleted: false,
};

const account = (id: string, label: string, digits: 6 | 8, origin = site): TwoFactorAccount => ({
  id, issuer: 'Example', label, digits, period: 30, algorithm: 'SHA1', secret: 'JBSWY3DPEHPK3PXP',
  createdAt: time, updatedAt: time, origins: [origin],
});

describe('field suggestion matching', () => {
  it('only matches exact linked HTTPS origins and prioritizes the identified account', () => {
    const accounts = [
      { ...account('pinned', 'other@example.test', 6), pinned: true },
      account('work', address, 6),
      account('eight', address, 8),
      account('wrong-host', address, 6, 'https://example.test'),
    ];
    expect(linkedAuthenticators(accounts, site, [address], 6).map((item) => item.id)).toEqual(['work', 'pinned']);
    expect(linkedAuthenticators(accounts, 'https://login.example.test:8443', [address])).toEqual([]);
  });

  it('filters linked inboxes by an explicit recipient and leaves unlabeled requests for the picker', () => {
    const other = { ...inbox, id: 'other', address: 'other@inbox.example.test' };
    expect(linkedInboxes([inbox, other], site, [address]).map((item) => item.id)).toEqual(['mail']);
    expect(linkedInboxes([inbox, other], site, ['unknown@inbox.example.test'])).toEqual([]);
    expect(linkedInboxes([inbox, other], site, []).map((item) => item.id)).toEqual(['mail', 'other']);
  });

  it('requires recent mail from the exact selected sender domain and recipient', () => {
    const link = inbox.sites![0];
    expect(eligibleMail(mail, inbox, link, time)).toBe(true);
    expect(eligibleMail({ ...mail, from: { name: 'mailer.example.test', address: 'signin@other.example.test' } }, inbox, link, time)).toBe(false);
    expect(eligibleMail({ ...mail, from: { name: 'Log in', address: 'signin@extra.mailer.example.test' } }, inbox, link, time)).toBe(false);
    expect(eligibleMail({ ...mail, to: [] }, inbox, link, time)).toBe(false);
    expect(eligibleMail({ ...mail, createdAt: new Date(time - EMAIL_CODE_MAX_AGE).toISOString() }, inbox, link, time)).toBe(false);
    expect(eligibleMail({ ...mail, createdAt: new Date(time + 60_000).toISOString() }, inbox, link, time)).toBe(false);
    expect(eligibleMail({ ...mail, isDeleted: true }, inbox, link, time)).toBe(false);
  });

  it('normalizes only explicit address, sender domain and HTTPS host formats', () => {
    expect(normalizeRecipient(' Work@Inbox.example.test ')).toBe(address);
    expect(normalizeRecipient('Account <work@inbox.example.test>')).toBeNull();
    expect(normalizeSenderDomain(' Mailer.Example.test ')).toBe('mailer.example.test');
    expect(normalizeSenderDomain('mailer.example.test/path')).toBeNull();
    expect(normalizeSenderDomain('*.mailer.example.test')).toBeNull();
    expect(sitePermissionPattern('https://login.example.test:8443')).toBe(site + '/*');
    expect(sitePermissionPattern('http://login.example.test')).toBeNull();
  });
});
