import { useState } from 'react';
import { CheckIcon, ChevronRightIcon, LinkIcon, TrashIcon, XMarkIcon } from '@heroicons/react/16/solid';
import type { MailAccount } from '@shared/types';
import { getFaviconUrl } from '@shared/favicon';
import { cn } from '@shared/ui';

interface MailAccountListProps {
  accounts: MailAccount[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onSites: (account: MailAccount) => void;
}

function MailAccountIcon({ account }: { account: MailAccount }) {
  const [faviconError, setFaviconError] = useState(false);
  const domain = account.address.split('@')[1];
  const faviconUrl = domain ? getFaviconUrl(domain) : null;
  const localPart = account.address.split('@')[0];

  if (faviconUrl && !faviconError) {
    return (
      <img
        src={faviconUrl}
        alt=""
        className="flex-shrink-0 w-9 h-9 rounded-lg bg-surface-2"
        onError={() => setFaviconError(true)}
      />
    );
  }

  return (
    <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-accent-soft flex items-center justify-center">
      <span className="text-accent text-xs font-bold uppercase">
        {localPart.charAt(0)}
      </span>
    </div>
  );
}

export default function MailAccountList({ accounts, selectedId, onSelect, onDelete, onSites }: MailAccountListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleDeleteClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setConfirmDeleteId(id);
  };

  const handleConfirmDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    onDelete(id);
    setConfirmDeleteId(null);
  };

  const handleCancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
  };

  return (
    <div className="section-enter min-h-0 flex-1 overflow-y-auto px-4 pb-3 sm:px-7">
      {accounts.map((account) => {
        const isSelected = selectedId === account.id;
        const isConfirming = confirmDeleteId === account.id;

        return (
          <div
            key={account.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(account.id)}
            onKeyDown={(event) => {
              if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                onSelect(account.id);
              }
            }}
            className={cn(
              'group w-full text-left px-3 py-2.5 flex items-center gap-3 border-b border-border cursor-pointer transition-colors duration-150',
              isSelected ? 'bg-surface-2' : 'hover:bg-surface-hover active:bg-surface-2'
            )}
          >
            <MailAccountIcon account={account} />

            {/* Info */}
            <div className="flex-1 min-w-0">
              {account.label && (
                <p className="text-xs text-accent font-medium truncate leading-tight">{account.label}</p>
              )}
              <p className="text-sm text-text truncate leading-tight">{account.address}</p>
            </div>
            {!!account.unreadCount && (
              <span className="min-w-5 rounded-full bg-accent px-1.5 py-0.5 text-center text-[10px] font-semibold text-accent-fg">
                {Math.min(account.unreadCount, 99)}
              </span>
            )}

            {/* Arrow / Delete */}
            {isConfirming ? (
              <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-label="Confirm delete"
                  onClick={(e) => handleConfirmDelete(e, account.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-danger hover:bg-danger-soft transition-colors duration-150"
                  title="Confirm delete"
                >
                  <CheckIcon width={14} height={14} />
                </button>
                <button
                  type="button"
                  aria-label="Cancel delete"
                  onClick={handleCancelDelete}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted hover:text-text hover:bg-surface-hover transition-colors duration-150"
                  title="Cancel"
                >
                  <XMarkIcon width={14} height={14} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  aria-label={'Linked sites for ' + account.address}
                  title="Linked sites"
                  onClick={(event) => { event.stopPropagation(); onSites(account); }}
                  className="grid size-7 place-items-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"
                >
                  <LinkIcon width={15} height={15} />
                </button>
                <button
                  type="button"
                  aria-label="Delete account"
                  onClick={(e) => handleDeleteClick(e, account.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-text-muted hover:text-danger hover:bg-danger-soft transition-all duration-150"
                  title="Delete account"
                >
                  <TrashIcon width={13} height={13} />
                </button>
                <ChevronRightIcon width={16} height={16} className="text-text-muted" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
