import { cn } from './cn';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  id?: string;
}

/** Accessible switch built on tokens. */
export function Toggle({ checked, onChange, disabled, label, id }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'toggle-track relative inline-flex h-5 w-9 shrink-0 items-center rounded-sm border',
        'transition-colors duration-(--motion-standard) focus-visible:outline-none',
        'focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50',
        checked ? 'border-text bg-text' : 'border-border-strong bg-surface-1'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'toggle-thumb inline-block size-3 rounded-xs transition-[translate,background-color] duration-(--motion-standard) ease-(--motion-ease)',
          checked ? 'translate-x-[19px] bg-bg' : 'translate-x-[3px] bg-text-muted'
        )}
      />
    </button>
  );
}
