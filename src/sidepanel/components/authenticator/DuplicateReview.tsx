import { useState } from 'react';
import { findDuplicates } from '@shared/accounts';
import { sendMessage } from '@shared/messages';
import type { TwoFactorAccount } from '@shared/types';
import { Button, Modal } from '@shared/ui';

export default function DuplicateReview({
  accounts,
  onChanged,
  onClose,
}: {
  accounts: TwoFactorAccount[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<TwoFactorAccount | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const groups = findDuplicates(accounts.filter((account) => !removed.includes(account.id)));
  const compareGroup = selected && groups.find((group) => group.accounts.some((account) => account.id === selected.id));
  const visible = selected ? (compareGroup ? [compareGroup] : []) : groups;

  async function remove() {
    if (!selected || pending) return;
    setPending(true);
    setError('');
    try {
      const response = await sendMessage<{ success?: boolean; error?: string }>({
        type: 'DELETE_DUPLICATE_ACCOUNT', accountId: selected.id, updatedAt: selected.updatedAt,
      });
      if (!response.success) throw new Error(response.error ?? 'Could not delete the account');
      setRemoved((ids) => [...ids, selected.id]);
      setSelected(null);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not delete the account');
      onChanged();
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => { if (!pending) onClose(); }}
      title={selected ? 'Confirm duplicate deletion' : 'Review duplicates'}
      size="lg"
      footer={selected && (
        <>
          <Button variant="secondary" disabled={pending} onClick={() => { setSelected(null); setError(''); }}>Back</Button>
          <Button variant="danger" disabled={pending || !compareGroup} onClick={() => void remove()}>
            {pending ? 'Deleting…' : 'Delete selected account'}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        {visible.length === 0 && <p className="text-sm text-text-muted">No duplicates to review.</p>}
        {selected && <p className="text-sm">Delete only if you can still sign in using the account you keep.</p>}
        {visible.map((group) => (
          <section key={JSON.stringify(group.accounts.map((account) => account.id))} className="space-y-2">
            <h3 className="text-sm font-medium">{group.reason}</h3>
            <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr))]">
              {group.accounts.map((account) => (
                <div key={account.id} className="min-w-0 space-y-1 rounded-md border border-border p-3">
                  <p className="break-words text-sm font-medium">{account.issuer}</p>
                  <p className="break-all text-xs text-text-secondary">{account.label || 'No account name'}</p>
                  <p className="text-xs text-text-muted">{account.digits} digits · {account.period}s · {account.algorithm}</p>
                  <p className="text-xs text-text-muted">Added {new Date(account.createdAt).toLocaleDateString()}</p>
                  {!!account.tags?.length && <p className="break-words text-xs text-text-muted">{account.tags.join(', ')}</p>}
                  {!selected ? (
                    <Button size="sm" variant="ghost" onClick={() => setSelected(account)}>Review deletion</Button>
                  ) : (
                    <p className={account.id === selected.id ? 'text-xs text-danger' : 'text-xs text-success'}>
                      {account.id === selected.id ? 'Selected for deletion' : 'Keep'}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
