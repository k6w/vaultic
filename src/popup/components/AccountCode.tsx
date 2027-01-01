import { CheckIcon } from '@heroicons/react/16/solid';
import type { useSmartCopy } from '@hooks/useSmartCopy';
import { useCountdown } from '@hooks/useCountdown';
import { cn } from '@shared/ui';
import CodeLifetime from './CodeLifetime';

interface AccountCodeProps {
  accountId: string;
  issuer: string;
  code: string;
  period: number;
  smartCopy: ReturnType<typeof useSmartCopy>;
  compact?: boolean;
  canCopy?: boolean;
}

export default function AccountCode({
  accountId,
  issuer,
  code,
  period,
  smartCopy,
  compact = false,
  canCopy = true,
}: AccountCodeProps) {
  const feedback = smartCopy.state?.id === accountId ? smartCopy.state : null;
  const copied = feedback?.kind === 'copied';
  const waiting = feedback?.kind === 'waiting';
  const remaining = useCountdown(period);
  const midpoint = Math.ceil(code.length / 2);
  const digits = code.slice(0, midpoint) + ' ' + code.slice(midpoint);
  const color = copied ? 'text-success' : remaining <= 5 ? 'text-danger' : remaining <= 10 ? 'text-warning' : 'text-text';
  const digitClass = cn(
    'text-left font-mono leading-none font-semibold tracking-[0.025em] whitespace-nowrap transition-colors',
    compact ? 'text-sm' : 'text-lg',
    color
  );

  return (
    <div className={cn("shrink-0", !compact && code.length > 6 ? "w-[132px]" : "w-[116px]")}>
      {canCopy ? (
        <button
          type="button"
          className={cn(
            'code-button control relative flex w-full items-center rounded-md py-2 pr-5 pl-1.5 hover:bg-surface-hover disabled:opacity-50',
            digitClass
          )}
          disabled={!/^\d+$/.test(code)}
          aria-label={`Copy ${issuer} code: ${digits}`}
          title={waiting ? 'Waiting for a fresh code' : copied ? 'Copied' : 'Copy code'}
          onClick={() => void smartCopy.copy({ id: accountId })}
        >
          {digits}
          {copied && <CheckIcon width={14} height={14} className="animate-feedback absolute right-0.5 text-success" />}
        </button>
      ) : (
        <span className={cn('block py-2 pl-1.5', digitClass)}>{digits}</span>
      )}
      <div className="px-1.5">
        <CodeLifetime remainingSeconds={remaining} period={period} compact={compact} />
      </div>
      {canCopy && (
        <span className={waiting ? 'block px-1.5 pt-1 text-[10px] text-text-muted' : 'sr-only'} role="status">
          {waiting ? `Copying in ${feedback.seconds}s` : copied ? 'Code copied' : ''}
        </span>
      )}
    </div>
  );
}
