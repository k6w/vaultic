import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  ArrowRightEndOnRectangleIcon,
  ArrowUpRightIcon,
  CommandLineIcon,
  LockClosedIcon,
  LinkIcon,
  ShieldCheckIcon,
  Square2StackIcon,
  ViewColumnsIcon,
} from '@heroicons/react/16/solid';
import { useVault } from '@hooks/useVault';
import { useTotp } from '@hooks/useTotp';
import { useTheme } from '@hooks/useTheme';
import { sendMessage } from '@shared/messages';
import { sortAccounts, matchesQuery, matchesOrigin } from '@shared/accounts';
import { requestAutofill } from '@shared/autofill-client';
import { useSmartCopy } from '@hooks/useSmartCopy';
import { activeHttpsOrigin } from '@shared/active-site';
import type { TwoFactorAccount } from '@shared/types';
import {
  Logo,
  ThemeToggle,
  IconButton,
  Button,
  Spinner,
  EmptyState,
  CommandPalette,
  useCommandPaletteHotkey,
  type Command,
} from '@shared/ui';
import SearchBar from './SearchBar';
import TOTPCard from './TOTPCard';

export default function TOTPList() {
  const { vault, loading, refetch } = useVault();
  const accounts = vault?.accounts ?? [];
  const codes = useTotp(accounts);
  const { toggleTheme } = useTheme();
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useCommandPaletteHotkey();
  const [activeOrigin, setActiveOrigin] = useState<string | null>(null);
  const clearSeconds = vault?.settings?.clipboardClearSeconds ?? 0;

  const smartCopy = useSmartCopy(clearSeconds);

  useEffect(() => {
    void activeHttpsOrigin().then(setActiveOrigin);
  }, []);

  const visible = useMemo(() => {
    const sorted = sortAccounts(accounts.filter((account) => matchesQuery(account, search)));
    return sorted.sort((a, b) => Number(matchesOrigin(b, activeOrigin)) - Number(matchesOrigin(a, activeOrigin)));
  }, [accounts, search, activeOrigin]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 1800);
  }, []);

  const handleFill = useCallback(
    async (_account: TwoFactorAccount, code: string) => {
      const res = await requestAutofill(code);
      flash(res.ok ? 'Filled on page' : res.error || 'No code field found');
    },
    [flash]
  );

  const openManager = async () => {
    try {
      if (chrome?.sidePanel?.open) {
        await chrome.sidePanel.open({ windowId: chrome.windows?.WINDOW_ID_CURRENT });
        window.close();
        return;
      }
    } catch {
      /* fall through */
    }
    const url = chrome.runtime.getURL('sidepanel/index.html');
    await chrome.tabs.create({ url });
    window.close();
  };

  const lockVault = () => void sendMessage({ type: 'LOCK' }).then(() => window.close());

  const commands = useMemo<Command[]>(() => {
    const accountCmds: Command[] = sortAccounts(accounts).flatMap((a) => {
      const code = codes.get(a.id) ?? '';
      return [
        {
          id: `copy-${a.id}`,
          title: `Copy ${a.issuer}`,
          subtitle: a.label || undefined,
          icon: <Square2StackIcon width={16} height={16} />,
          keywords: `${a.label ?? ''} ${(a.tags ?? []).join(' ')}`,
          run: () => smartCopy.copy(a),
        },
        {
          id: `fill-${a.id}`,
          title: `Fill ${a.issuer} on page`,
          icon: <ArrowRightEndOnRectangleIcon width={16} height={16} />,
          keywords: 'autofill',
          run: () => handleFill(a, code),
        },
        ...(activeOrigin ? [{
          id: `site-${a.id}`,
          title: `${matchesOrigin(a, activeOrigin) ? 'Unlink' : 'Link'} ${a.issuer}`,
          subtitle: activeOrigin,
          icon: <LinkIcon width={16} height={16} />,
          run: async () => {
            try {
              const result = await sendMessage<{ success?: boolean; error?: string }>({
                type: 'SET_ACCOUNT_SITE',
                accountId: a.id,
                origin: activeOrigin,
                linked: !matchesOrigin(a, activeOrigin),
              });
              if (!result.success) throw new Error(result.error ?? 'Could not update the site');
              refetch();
              flash(matchesOrigin(a, activeOrigin) ? 'Site unlinked' : 'Site linked');
            } catch (reason) {
              flash(reason instanceof Error ? reason.message : 'Could not update the site');
            }
          },
        }] : []),
      ];
    });
    const actions: Command[] = [
      { id: 'act-manager', title: 'Open manager', icon: <ViewColumnsIcon width={16} height={16} />, run: openManager },
      {
        id: 'act-theme',
        title: 'Toggle light / dark mode',
        icon: <CommandLineIcon width={16} height={16} />,
        keywords: 'dark light appearance',
        run: toggleTheme,
      },
      {
        id: 'act-lock',
        title: 'Lock vault',
        icon: <LockClosedIcon width={16} height={16} />,
        run: lockVault,
      },
    ];
    return [...accountCmds, ...actions];
  }, [accounts, codes, activeOrigin, flash, handleFill, toggleTheme, smartCopy.copy, refetch]);

  if (loading && !vault) {
    return (
      <div className="flex items-center justify-center h-full">
        <Spinner size={22} />
      </div>
    );
  }

  return (
    <main className="relative flex h-full flex-col">
      <header className="surface-plate flex h-15 shrink-0 items-center justify-between border-b border-border bg-surface-1 px-5">
        <Logo size={23} />
        <ThemeToggle />
      </header>

      <div className="section-enter shrink-0 px-5 pt-5 pb-3">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h1 className="text-[29px] leading-tight font-medium tracking-[-0.055em]">Authenticator</h1>
          <span className="font-mono text-xs text-text-muted">
            {search ? `${visible.length}/${accounts.length}` : accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>
        <SearchBar
          value={search}
          onChange={(value) => { smartCopy.cancel(); setSearch(value); }}
          onCopyFirst={visible[0] ? () => void smartCopy.copy(visible[0]) : undefined}
          onCancelCopy={smartCopy.state?.kind === 'waiting' ? smartCopy.cancel : undefined}
        />
        {smartCopy.state?.kind === 'error' && <p role="alert" className="pt-2 text-xs text-danger">{smartCopy.state.message}</p>}
      </div>

      <div className="section-enter min-h-0 flex-1 overflow-y-auto px-5 pb-3">
        {visible.length === 0 ? (
          <EmptyState
            className="h-full"
            icon={<ShieldCheckIcon width={26} height={26} />}
            title={search ? 'No matches' : 'No accounts yet'}
          />
        ) : (
          <div className="account-ledger border-t border-border">
            {visible.map((account) => (
              <TOTPCard
                key={account.id}
                account={account}
                code={codes.get(account.id) ?? '------'}
                smartCopy={smartCopy}
                onFill={handleFill}
              />
            ))}
          </div>
        )}
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t border-border bg-surface-1 px-5 py-2.5">
        <Button variant="secondary" className="min-w-0 flex-1 justify-start" onClick={openManager}>
          <ViewColumnsIcon width={18} height={18} />
          <span className="truncate">Open manager</span>
          <ArrowUpRightIcon width={14} height={14} className="ml-auto shrink-0 text-text-muted" />
        </Button>
        <div className="icon-bar shrink-0">
          <IconButton label="Command palette (Ctrl/Command K)" size="sm" onClick={() => setPaletteOpen(true)}>
            <CommandLineIcon width={19} height={19} />
          </IconButton>
          <IconButton label="Lock vault" size="sm" onClick={lockVault}>
            <LockClosedIcon width={19} height={19} />
          </IconButton>
        </div>
      </footer>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />

      {/* Toast */}
      {toast && (
        <div role="status" className="pointer-events-none absolute bottom-19 left-1/2 -translate-x-1/2 rounded-md bg-surface-2 border border-border px-3.5 py-1.5 text-xs text-text shadow-pop animate-fade-in">
          {toast}
        </div>
      )}
    </main>
  );
}
