import { useEffect, useRef } from 'react';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/16/solid';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onCopyFirst?: () => void;
  onCancelCopy?: () => void;
}

export default function SearchBar({ value, onChange, onCopyFirst, onCancelCopy }: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;

      event.preventDefault();
      inputRef.current?.focus();
    }

    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  return (
    <div className="relative">
      <MagnifyingGlassIcon
        width={16}
        height={16}
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
      />
      <input
        ref={inputRef}
        type="search"
        aria-label="Search accounts"
        aria-keyshortcuts="/"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && onCopyFirst) {
            event.preventDefault();
            if (!event.repeat) onCopyFirst();
          }
          if (event.key === 'Escape' && (value || onCancelCopy)) {
            event.preventDefault();
            onCancelCopy?.();
            if (value) onChange('');
          }
        }}
        placeholder="Search accounts"
        className="field-well h-10 w-full rounded-md border border-border bg-surface-1 pr-9 pl-9 text-sm text-text placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/40 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-hover hover:text-text"
        >
          <XMarkIcon width={14} height={14} />
        </button>
      ) : (
        <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-text-muted">
          /
        </kbd>
      )}
    </div>
  );
}
