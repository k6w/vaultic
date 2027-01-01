import { useCallback, useEffect, useRef, useState } from 'react';
import { sendMessage } from '@shared/messages';
import { copyWithClear } from '@shared/clipboard';
import type { TwoFactorAccount } from '@shared/types';

type CopyState =
  | { kind: 'waiting'; id: string; seconds: number }
  | { kind: 'copied'; id: string }
  | { kind: 'error'; id: string; message: string };

export function useSmartCopy(clearSeconds: number) {
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<CopyState | null>(null);

  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setState(null);
  }, []);

  useEffect(() => {
    const cancelWhenHidden = () => { if (document.hidden) cancel(); };
    document.addEventListener('visibilitychange', cancelWhenHidden);
    return () => {
      request.current?.abort();
      document.removeEventListener('visibilitychange', cancelWhenHidden);
    };
  }, [cancel]);

  useEffect(() => {
    if (state?.kind !== 'copied') return;
    const timeout = window.setTimeout(() => setState(null), 1600);
    return () => window.clearTimeout(timeout);
  }, [state]);

  const copy = useCallback(async (account: Pick<TwoFactorAccount, 'id'>) => {
    cancel();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;

    try {
      while (!signal.aborted) {
        const result = await sendMessage<{ waitUntil?: number; code?: string; error?: string }>({
          type: 'GENERATE_TOTP',
          accountId: account.id,
          waitForFresh: true,
        });
        if (signal.aborted) return;
        if (result.error) throw new Error(result.error);

        if (result.waitUntil) {
          const until = result.waitUntil + 40;
          let remaining = until - Date.now();
          while (remaining > 0 && !signal.aborted) {
            setState({ kind: 'waiting', id: account.id, seconds: Math.ceil(Math.max(1, remaining - 40) / 1000) });
            await pause(Math.min(250, remaining), signal);
            remaining = until - Date.now();
          }
          continue;
        }

        if (!result.code) throw new Error('No code available');
        await copyWithClear(result.code, clearSeconds);
        if (!signal.aborted) setState({ kind: 'copied', id: account.id });
        return;
      }
    } catch (error) {
      if (!signal.aborted) setState({
        kind: 'error',
        id: account.id,
        message: error instanceof Error ? error.message : 'Could not copy the code',
      });
    }
  }, [cancel, clearSeconds]);

  return { copy, cancel, state };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = window.setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}
