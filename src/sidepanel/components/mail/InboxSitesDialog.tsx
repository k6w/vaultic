import { useEffect, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/16/solid';
import { activeHttpsOrigin } from '@shared/active-site';
import { normalizeOrigin } from '@shared/accounts';
import { normalizeSenderDomain } from '@shared/field-suggestions';
import { sendMessage } from '@shared/messages';
import type { MailAccount } from '@shared/types';
import { Button, Input, Modal, IconButton } from '@shared/ui';
import SiteAccessButton from '../SiteAccessButton';

export default function InboxSitesDialog({
  account,
  onChanged,
  onClose,
}: {
  account: MailAccount;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [sites, setSites] = useState(account.sites ?? []);
  const [site, setSite] = useState('');
  const [sender, setSender] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void activeHttpsOrigin().then((origin) => {
      if (origin) setSite((current) => current || origin);
    });
  }, []);

  async function change(value: string, linked: boolean) {
    const origin = normalizeOrigin(value.trim());
    const senderDomain = origin ? normalizeSenderDomain(sender.trim() || new URL(origin).hostname) : null;
    if (!origin || (linked && !senderDomain)) {
      setError(!origin ? 'Enter an HTTPS site.' : 'Enter a sender domain without a path.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await sendMessage<{ success?: boolean; error?: string }>({
        type: 'SET_INBOX_SITE', accountId: account.id, origin, senderDomain: senderDomain ?? undefined, linked,
      });
      if (!response.success) throw new Error(response.error ?? 'Could not change the linked site');
      setSites((previous) => {
        const remaining = previous.filter((entry) => entry.origin !== origin);
        return linked && senderDomain ? [...remaining, { origin, senderDomain }] : remaining;
      });
      if (linked) { setSite(''); setSender(''); }
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change the linked site');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Inbox linked sites" description={account.address}>
      <div className="space-y-3">
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void change(site, true); }}>
          <Input aria-label="Inbox HTTPS site" placeholder="https://example.com" value={site} onChange={(event) => setSite(event.target.value)} />
          <Input aria-label="Verification email sender domain" placeholder="Sender domain (optional)" value={sender} onChange={(event) => setSender(event.target.value)} />
          <p className="text-xs text-text-muted">Use the sender’s email domain if it differs from the site hostname.</p>
          <Button type="submit" size="sm" disabled={busy || !site.trim()}>Link inbox</Button>
        </form>
        {sites.map((entry) => (
          <div className="flex flex-wrap items-center gap-2 border-b border-border py-2" key={entry.origin}>
            <div className="min-w-[140px] flex-1">
              <p className="break-all text-sm">{entry.origin}</p>
              <p className="break-all text-xs text-text-muted">From @{entry.senderDomain}</p>
            </div>
            <SiteAccessButton origin={entry.origin} />
            <IconButton label={'Unlink inbox from ' + entry.origin} size="sm" disabled={busy} onClick={() => void change(entry.origin, false)}>
              <XMarkIcon width={16} height={16} />
            </IconButton>
          </div>
        ))}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
