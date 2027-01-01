import { useCallback, useEffect, useRef, useState } from 'react';
import { copyWithClear } from '@shared/clipboard';

export function useCopyFeedback(value: string, clearSeconds: number) {
  const [copied, setCopied] = useState(false);
  const reset = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(reset.current), []);

  const copy = useCallback(async () => {
    try {
      await copyWithClear(value, clearSeconds);
      window.clearTimeout(reset.current);
      setCopied(true);
      reset.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // The clipboard can be unavailable while the document is unfocused.
    }
  }, [value, clearSeconds]);

  return { copy, copied };
}
