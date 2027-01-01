import { useState, useCallback } from 'react';
import { EllipsisHorizontalIcon, LinkIcon, PencilIcon, TrashIcon } from '@heroicons/react/16/solid';
import { PinIcon, PinOffIcon, QrIcon } from '@shared/ui/VaultIcons';
import type { useSmartCopy } from '@hooks/useSmartCopy';
import AccountCode from '../../../popup/components/AccountCode';
import type { TwoFactorAccount, ListDensity } from '@shared/types';
import { Button, Modal, ServiceIcon, cn } from '@shared/ui';

export interface AccountRowProps {
  account: TwoFactorAccount;
  code: string;
  density: ListDensity;
  smartCopy: ReturnType<typeof useSmartCopy>;
  onSites: (account: TwoFactorAccount) => void;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onEdit: (a: TwoFactorAccount) => void;
  onDelete: (id: string) => void;
  onTogglePin: (a: TwoFactorAccount) => void;
  onShowQr: (a: TwoFactorAccount) => void;
}

export default function AccountRow({
  account,
  code,
  density,
  smartCopy,
  onSites,
  selectMode,
  selected,
  onToggleSelect,
  onEdit,
  onDelete,
  onTogglePin,
  onShowQr,
}: AccountRowProps) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const closeActions = useCallback(() => setActionsOpen(false), []);
  const compact = density === 'compact';

  const handleClick = (e: React.MouseEvent) => {
    if (!e.currentTarget.contains(e.target as Node) || (e.target as HTMLElement).closest('[data-action]')) return;
    onToggleSelect(account.id);
  };

  return (
    <div
      onClick={selectMode ? handleClick : undefined}
      className={cn(
        'relative flex items-center gap-2 border-b border-border transition-colors duration-150 sm:gap-3',
        compact ? 'px-1 py-1' : 'px-1 py-2.5',
        selectMode && 'cursor-pointer',
        selected ? 'bg-accent-soft' : 'hover:bg-surface-1'
      )}
    >
      {selectMode && (
        <input
          data-action
          type="checkbox"
          aria-label={`Select ${account.issuer}`}
          checked={selected}
          onChange={() => onToggleSelect(account.id)}
          className="size-4 shrink-0 accent-accent"
        />
      )}

      <div className="relative">
        <ServiceIcon
          issuer={account.issuer}
          icon={account.icon}
          size={compact ? 34 : 42}
        />
        {account.pinned && !selectMode && (
          <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-accent text-accent-fg">
            <PinIcon width={10} height={10} />
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className="truncate text-sm font-medium leading-tight text-text">{account.issuer}</p>
        {account.label && (
          <p className="truncate text-[11px] leading-tight text-text-muted">{account.label}</p>
        )}
        {!compact && account.tags && account.tags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {account.tags.slice(0, 3).map((t) => (
              <span
                key={t}
                className="border border-border px-1.5 py-px text-[10px] text-text-muted"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      <AccountCode
        accountId={account.id}
        issuer={account.issuer}
        code={code}
        period={account.period}
        compact={compact}
        smartCopy={smartCopy}
        canCopy={!selectMode}
      />
      {!selectMode && (
        <div className="flex shrink-0 items-center">
          <button
            data-action
            type="button"
            aria-label={`Actions for ${account.issuer}`}
            aria-haspopup="dialog"
            onClick={() => setActionsOpen(true)}
            className="flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"
          >
            <EllipsisHorizontalIcon width={21} height={21} />
          </button>
        </div>
      )}
      {actionsOpen && (
        <Modal open onClose={closeActions} title={account.issuer} description={account.label} size="sm">
          <div className="grid gap-1">
            <Button className="justify-start" variant="ghost" onClick={() => { closeActions(); onTogglePin(account); }}>
              {account.pinned ? <PinOffIcon width={15} height={15} /> : <PinIcon width={15} height={15} />}
              {account.pinned ? 'Unpin account' : 'Pin account'}
            </Button>
            <Button className="justify-start" variant="ghost" onClick={() => { closeActions(); onShowQr(account); }}>
              <QrIcon width={15} height={15} /> Show QR code
            </Button>
            <Button className="justify-start" variant="ghost" onClick={() => { closeActions(); onSites(account); }}>
              <LinkIcon width={15} height={15} /> Linked sites
            </Button>
            <Button className="justify-start" variant="ghost" onClick={() => { closeActions(); onEdit(account); }}>
              <PencilIcon width={15} height={15} /> Edit account
            </Button>
            <div className="mt-1 border-t border-border pt-2">
              <Button
                block
                className="justify-start text-danger hover:bg-danger-soft hover:text-danger"
                variant="ghost"
                onClick={() => { closeActions(); onDelete(account.id); }}
              >
                <TrashIcon width={15} height={15} /> Delete account
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
