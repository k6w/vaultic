import type { ReactNode } from 'react';

export default function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-4 pt-5 pb-4 sm:px-7 sm:pt-8">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-medium tracking-[-0.05em] sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
