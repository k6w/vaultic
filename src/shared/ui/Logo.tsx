import mark from '../../../public/icons/icon.svg';
import { cn } from './cn';

export function Logo({ size = 23, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 select-none', className)}>
      <img src={mark} width={size} height={size} alt="" className="shrink-0 invert dark:invert-0" />
      <span className="font-display font-semibold tracking-[-0.044em] text-text" style={{ fontSize: size * 0.82 }}>
        Vaultic
      </span>
    </span>
  );
}
