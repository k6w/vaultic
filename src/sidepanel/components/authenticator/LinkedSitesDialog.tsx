import { useEffect, useState } from 'react';
import { LinkIcon, XMarkIcon } from '@heroicons/react/16/solid';
import { activeHttpsOrigin } from '@shared/active-site';
import { normalizeOrigin } from '@shared/accounts';
import { sendMessage } from '@shared/messages';
import type { TwoFactorAccount } from '@shared/types';
import { Button, IconButton, Input, Modal } from '@shared/ui';
import SiteAccessButton from '../SiteAccessButton';

export default function LinkedSitesDialog({
  account,
  onChanged,
  onClose,
}: {
  account: TwoFactorAccount;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [sites, setSites] = useState(account.origins ?? []);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { void activeHttpsOrigin().then(setActive); }, []);

  async function update(value: string, linked: boolean) {
    const origin = normalizeOrigin(value.trim());
    if (!origin) {
      setError('Enter an HTTPS site.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const result = await sendMessage<{ success?: boolean; error?: string }>({
        type: 'SET_ACCOUNT_SITE', accountId: account.id, origin, linked,
      });
      if (!result.success) throw new Error(result.error ?? 'Could not update the site');
      setSites((previous) => {
        const remaining = previous.filter((item) => item.toLowerCase() !== origin);
        return linked ? [...remaining, origin] : remaining;
      });
      if (linked) setInput('');
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the site');
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Linked sites" description={account.issuer}>
      <div className="space-y-3">
        {active && !sites.includes(active) && (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => void update(active, true)}>
            <LinkIcon width={15} height={15} /> Link current site
          </Button>
        )}
        <form className="flex items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          void update(input, true);
        }}>
          <Input aria-label="HTTPS site" placeholder="https://example.com" value={input} onChange={(event) => setInput(event.target.value)} />
          <Button type="submit" size="sm" disabled={pending || !input.trim()}>Link</Button>
        </form>
        {sites.length === 0 && <p className="text-sm text-text-muted">No linked sites</p>}
        {sites.map((site) => (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-sm" key={site}>
            <span className="min-w-[140px] flex-1 break-all">{site}</span>
            <SiteAccessButton origin={site} />
            <IconButton label={`Unlink ${site}`} size="sm" disabled={pending} onClick={() => void update(site, false)}>
              <XMarkIcon width={16} height={16} />
            </IconButton>
          </div>
        ))}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
