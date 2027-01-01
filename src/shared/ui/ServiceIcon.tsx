import { useState } from 'react';
import { getFaviconUrl } from '@shared/favicon';
import { cn } from './cn';

export interface ServiceIconProps {
  issuer: string;
  icon?: string;
  size?: number;
  className?: string;
}

/** Favicon for a service with an initial fallback. */
export function ServiceIcon({ issuer, icon, size = 36, className }: ServiceIconProps) {
  const [failed, setFailed] = useState(false);
  const url = getFaviconUrl(issuer, icon);

  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        onError={() => setFailed(true)}
        className={cn('flex-shrink-0 rounded-md object-cover bg-surface-2 grayscale', className)}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <div
      className={cn('flex shrink-0 items-center justify-center rounded-md border border-border bg-surface-1', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="font-mono font-medium text-text-secondary" style={{ fontSize: size * 0.42 }}>
        {(issuer || '?').charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
