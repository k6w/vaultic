import { getVault, getVaultEpoch, isLocked, saveVault } from './lock-manager';
import { MailTmClient } from '@shared/mail-api';

export function setupMailPolling(): void {
  chrome.alarms.create('mailPoll', { periodInMinutes: 1 });
}

export async function pollMail(): Promise<void> {
  if (isLocked()) return;
  const vault = getVault();
  if (!vault?.settings.notifyNewMail || !vault.mailAccounts.length) return;

  const epoch = getVaultEpoch();
  const updates = new Map<string, { before?: string; latest: string; count: number }>();
  for (const account of vault.mailAccounts) {
    if (!account.token || getVaultEpoch() !== epoch) continue;
    try {
      const { messages } = await MailTmClient.getMessages(account.token, 1);
      const latest = messages[0]?.id;
      if (!latest || latest === account.lastSeenMessageId) continue;
      const previousIndex = messages.findIndex((message) => message.id === account.lastSeenMessageId);
      const count = account.lastSeenMessageId ? (previousIndex < 0 ? messages.length : previousIndex) : 0;
      updates.set(account.id, { before: account.lastSeenMessageId, latest, count });
    } catch {
      // A failed account must not block polling the remaining inboxes.
    }
  }

  if (getVaultEpoch() !== epoch) return;
  let newMail = 0;
  if (updates.size) {
    try {
      await saveVault((current) => {
        if (getVaultEpoch() !== epoch || !current.settings.notifyNewMail) return current;
        const mailAccounts = current.mailAccounts.map((account) => {
          const update = updates.get(account.id);
          if (!update || account.lastSeenMessageId !== update.before) return account;
          newMail += update.count;
          return { ...account, lastSeenMessageId: update.latest, unreadCount: (account.unreadCount ?? 0) + update.count };
        });
        return { ...current, mailAccounts };
      });
    } catch {
      // The vault can lock while a poll is in flight.
      return;
    }
  }
  if (getVaultEpoch() !== epoch) return;
  const unread = (getVault()?.mailAccounts ?? []).reduce((total, account) => total + (account.unreadCount ?? 0), 0);
  await chrome.action.setBadgeText({ text: unread ? String(Math.min(unread, 99)) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#246bfd' });
  if (newMail > 0) {
    await chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
      title: newMail === 1 ? 'New private email' : `${newMail} new private emails`,
      message: 'Open Vaultic to view your inbox.',
    });
  }
}
