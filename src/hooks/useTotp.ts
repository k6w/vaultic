import { useEffect, useState } from 'react';
import { generateTOTP } from '@shared/totp';
import type { TwoFactorAccount } from '@shared/types';

const EMPTY_CODES = new Map<string, string>();

export function useTotp(accounts: TwoFactorAccount[]): Map<string, string> {
  const [codes, setCodes] = useState(EMPTY_CODES);

  useEffect(() => {
    if (!accounts.length) {
      setCodes(EMPTY_CODES);
      return;
    }

    const steps = new Map<string, number>();
    const currentCodes = new Map<string, string>();
    const refresh = () => {
      const now = Date.now();
      let changed = false;

      for (const account of accounts) {
        const step = Math.floor(now / (account.period * 1000));
        if (steps.get(account.id) === step) continue;
        steps.set(account.id, step);
        changed = true;
        try {
          currentCodes.set(account.id, generateTOTP(account, now));
        } catch {
          currentCodes.set(account.id, '------');
        }
      }

      if (changed) setCodes(new Map(currentCodes));
    };
    refresh();
    const timer = window.setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [accounts]);

  return codes;
}
