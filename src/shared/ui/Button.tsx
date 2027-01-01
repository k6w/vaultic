import { forwardRef } from 'react';
import { cn } from './cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
type Size = 'sm' | 'md' | 'lg';

const base =
  'control inline-flex items-center justify-center gap-2 font-medium select-none ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ' +
  'disabled:opacity-50 disabled:pointer-events-none';

const variants: Record<Variant, string> = {
  primary: 'control-raised bg-accent text-accent-fg hover:bg-accent-hover',
  secondary:
    'surface-plate bg-surface-1 text-text border border-border hover:bg-surface-hover hover:border-border-strong',
  ghost: 'text-text-secondary hover:bg-surface-hover hover:text-text',
  danger: 'bg-danger-soft text-danger border border-danger/30 hover:border-danger',
  soft: 'bg-accent-soft text-accent hover:brightness-110',
};

const sizes: Record<Size, string> = {
  sm: 'h-9 px-3 text-xs rounded-md',
  md: 'h-10 px-4 text-sm rounded-md',
  lg: 'h-11 px-5 text-sm rounded-lg',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  pill?: boolean;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', pill, block, className, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        base,
        variants[variant],
        sizes[size],
        pill && 'rounded-full',
        block && 'w-full',
        className
      )}
      {...props}
    />
  );
});

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  label: string;
}

const iconSizes: Record<Size, string> = {
  sm: 'h-9 w-9 rounded-md',
  md: 'h-10 w-10 rounded-md',
  lg: 'h-11 w-11 rounded-lg',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', size = 'md', label, className, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(base, variants[variant], iconSizes[size], 'p-0', className)}
      {...props}
    />
  );
});
