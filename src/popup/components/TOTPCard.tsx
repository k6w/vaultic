import { ArrowRightEndOnRectangleIcon } from '@heroicons/react/16/solid';
import { PinIcon } from '@shared/ui/VaultIcons';
import AccountCode from './AccountCode';
import type { useSmartCopy } from '@hooks/useSmartCopy';
import type { TwoFactorAccount } from '@shared/types';
import { IconButton, ServiceIcon } from '@shared/ui';

interface TOTPCardProps {
  account: TwoFactorAccount;
  code: string;
  /** Seconds after which the clipboard auto-clears (0 disables). */
  smartCopy: ReturnType<typeof useSmartCopy>;
  /** When provided, a Fill action appears (autofill into page). */
  onFill?: (account: TwoFactorAccount, code: string) => void;
}

export default function TOTPCard({
  account,
  code,
  smartCopy,
  onFill,
}: TOTPCardProps) {
  return (
    <div
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-border px-1 py-3 transition-colors hover:bg-surface-1"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <ServiceIcon issuer={account.issuer} icon={account.icon} size={42} />
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium leading-tight">
            <span className="truncate">{account.issuer}</span>
            {account.pinned && <PinIcon width={13} height={13} className="shrink-0 text-text-muted" aria-label="Pinned" />}
          </p>
          {account.label && <p className="mt-1 truncate text-[11px] leading-tight text-text-muted">{account.label}</p>}
        </div>
      </div>
      <AccountCode accountId={account.id} issuer={account.issuer} code={code} period={account.period} smartCopy={smartCopy} />
      {onFill && (
        <IconButton label={`Fill ${account.issuer} on current page`} size="sm" onClick={() => onFill(account, code)}>
          <ArrowRightEndOnRectangleIcon width={21} height={21} />
        </IconButton>
      )}
    </div>
  );
}
