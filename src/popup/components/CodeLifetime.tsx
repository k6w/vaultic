import { useLayoutEffect, useRef } from 'react';

interface CodeLifetimeProps {
  remainingSeconds: number;
  period: number;
  compact?: boolean;
}

export default function CodeLifetime({ remainingSeconds, period, compact }: CodeLifetimeProps) {
  const fill = useRef<HTMLSpanElement>(null);
  const previous = useRef(remainingSeconds);
  const ratio = Math.max(0, Math.min(1, remainingSeconds / period));
  const color = remainingSeconds <= 5
    ? 'var(--danger)'
    : remainingSeconds <= 10
      ? 'var(--warning)'
      : 'var(--text-muted)';

  useLayoutEffect(() => {
    const refill = remainingSeconds > previous.current;
    fill.current?.style.setProperty('--meter-duration', refill ? '140ms' : '1000ms');
    previous.current = remainingSeconds;
  }, [remainingSeconds]);

  return (
    <span
      className="flex items-center gap-2 font-mono text-[10px] leading-none"
      style={{ color }}
      aria-label={`Code refreshes in ${remainingSeconds} seconds`}
      role="img"
    >
      {!compact && (
        <span className="code-lifetime h-[3px] flex-1 overflow-hidden rounded-sm bg-border" aria-hidden="true">
          <span ref={fill} className="code-lifetime-fill block h-full origin-left rounded-sm bg-current" style={{ transform: `scaleX(${ratio})` }} />
        </span>
      )}
      <span aria-hidden="true">{remainingSeconds}s</span>
    </span>
  );
}
