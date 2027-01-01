import { useCallback, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  AdjustmentsHorizontalIcon,
  ArrowsRightLeftIcon,
  BookmarkIcon,
  CommandLineIcon,
  EnvelopeIcon,
  LockClosedIcon,
  ShieldCheckIcon,
  Square2StackIcon,
} from '@heroicons/react/16/solid';
import { CommandPalette, IconButton, Logo, Spinner, ThemeToggle, type Command, useCommandPaletteHotkey } from '@shared/ui';
import { useVault } from '@hooks/useVault';
import { useSmartCopy } from '@hooks/useSmartCopy';
import { useTheme } from '@hooks/useTheme';
import { sendMessage } from '@shared/messages';
import { backupIsDue, DEFAULT_ACCOUNT_FILTER, sortAccounts } from '@shared/accounts';
import type { AccountViewFilter, SavedView } from '@shared/types';
import AuthenticatorTab from './authenticator/AuthenticatorTab';
import MailTab from './mail/MailTab';
import ImportExportTab from './import-export/ImportExportTab';
import SettingsTab from './settings/SettingsTab';

type TabId = 'authenticator' | 'mail' | 'import-export' | 'settings';

const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'authenticator', label: 'Codes' },
  { id: 'mail', label: 'Inbox' },
  { id: 'import-export', label: 'Backups' },
  { id: 'settings', label: 'Settings' },
];

export default function Sidebar() {
  const [{ id: activeTab, direction }, setTab] = useState<{ id: TabId; direction: 'forward' | 'backward' }>({
    id: 'authenticator',
    direction: 'forward',
  });
  const requestedTab = useRef<TabId>('authenticator');
  const currentTransition = useRef<ViewTransition | null>(null);
  const { vault, loading, refetch } = useVault();
  const { toggleTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useCommandPaletteHotkey();
  const smartCopy = useSmartCopy(vault?.settings.clipboardClearSeconds ?? 0);
  const [filter, setFilter] = useState<AccountViewFilter>(DEFAULT_ACCOUNT_FILTER);

  const lockVault = () => void sendMessage({ type: 'LOCK' }).then(() => location.reload());

  const selectTab = useCallback((next: TabId) => {
    const previous = requestedTab.current;
    if (previous === next) return;
    requestedTab.current = next;
    smartCopy.cancel();
    const direction = tabs.findIndex((tab) => tab.id === next) > tabs.findIndex((tab) => tab.id === previous)
      ? 'forward'
      : 'backward';
    const update = () => setTab({ id: next, direction });
    if (previous === 'settings' || previous === 'import-export') refetch();

    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update();
      return;
    }

    currentTransition.current?.skipTransition();
    document.documentElement.dataset.tabDirection = direction;
    const transition = document.startViewTransition(() => {
      if (requestedTab.current === next) flushSync(update);
    });
    currentTransition.current = transition;
    // A rapid second switch can skip the previous snapshot.
    void transition.ready.catch(() => {});
    void transition.finished.then(cleanup, cleanup);

    function cleanup() {
      if (currentTransition.current !== transition) return;
      currentTransition.current = null;
      delete document.documentElement.dataset.tabDirection;
    }
  }, [refetch, smartCopy.cancel]);

  const applyView = useCallback((view: SavedView) => {
    smartCopy.cancel();
    setFilter({ query: view.query, folder: view.folder, pinnedOnly: view.pinnedOnly });
    selectTab('authenticator');
  }, [selectTab, smartCopy.cancel]);

  function handleTabKeys(event: KeyboardEvent<HTMLElement>) {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(event.target);
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (index + 1) % tabs.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons[next]?.focus();
    selectTab(tabs[next].id);
  }

  const commands = useMemo<Command[]>(() => {
    const accountCommands: Command[] = sortAccounts(vault?.accounts ?? []).map((account) => ({
      id: `copy-${account.id}`,
      title: `Copy ${account.issuer}`,
      subtitle: account.label || undefined,
      icon: <Square2StackIcon width={16} height={16} />,
      keywords: (account.tags ?? []).join(' '),
      run: () => smartCopy.copy(account),
    }));
    return [
      ...accountCommands,
      ...(vault?.savedViews ?? []).map((view) => ({
        id: `view-${view.id}`,
        title: `Open view: ${view.name}`,
        subtitle: view.query || undefined,
        icon: <BookmarkIcon width={16} height={16} />,
        run: () => applyView(view),
      })),
      { id: 'go-auth', title: 'Go to Codes', icon: <ShieldCheckIcon width={16} height={16} />, run: () => selectTab('authenticator') },
      { id: 'go-mail', title: 'Go to Inbox', icon: <EnvelopeIcon width={16} height={16} />, run: () => selectTab('mail') },
      { id: 'go-data', title: 'Go to Backups', icon: <ArrowsRightLeftIcon width={16} height={16} />, run: () => selectTab('import-export') },
      { id: 'go-settings', title: 'Go to Settings', icon: <AdjustmentsHorizontalIcon width={16} height={16} />, run: () => selectTab('settings') },
      {
        id: 'theme', title: 'Toggle light / dark mode', icon: <CommandLineIcon width={16} height={16} />, keywords: 'system dark light appearance',
        run: toggleTheme,
      },
      {
        id: 'lock', title: 'Lock vault', icon: <LockClosedIcon width={16} height={16} />,
        run: lockVault,
      },
    ];
  }, [vault?.accounts, vault?.savedViews, smartCopy.copy, applyView, selectTab, toggleTheme]);

  const content = {
    authenticator: <AuthenticatorTab vault={vault} refetch={refetch} smartCopy={smartCopy} filter={filter} setFilter={setFilter} applyView={applyView} />,
    mail: <MailTab vault={vault} refetch={refetch} />,
    'import-export': <ImportExportTab onBackupChanged={refetch} backupDue={!!vault && backupIsDue(vault)} />,
    settings: <SettingsTab />,
  }[activeTab];

  return (
    <div className="manager-shell">
      <header className="manager-nav">
        <div className="manager-brand">
          <Logo size={24} />
        </div>
        <nav
          className="manager-tabs"
          aria-label="Vaultic sections"
          onKeyDown={handleTabKeys}
          style={{ '--tab-index': tabs.findIndex((tab) => tab.id === activeTab) } as CSSProperties}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              className="manager-tab"
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <div className="manager-theme"><ThemeToggle /></div>
      </header>

      <main className="manager-main" data-tab-direction={direction}>
        {loading && !vault && activeTab === 'authenticator' ? (
          <div className="grid h-full place-items-center"><Spinner size={22} /></div>
        ) : (
          <div key={activeTab} className="manager-pane min-h-0 flex-1">{content}</div>
        )}
        {activeTab === 'authenticator' && vault && backupIsDue(vault) && (
          <div className="manager-backup">
            <span>{vault.settings.lastBackupAt ? 'Accounts changed since your last backup.' : 'Your vault needs its first backup.'}</span>
            <button type="button" className="font-medium text-text underline underline-offset-2" onClick={() => selectTab('import-export')}>Back up</button>
          </div>
        )}
        {activeTab !== 'authenticator' && smartCopy.state && (
          <p role="status" className="manager-backup">
            {smartCopy.state.kind === 'error' ? smartCopy.state.message
              : smartCopy.state.kind === 'waiting' ? `Copying in ${smartCopy.state.seconds}s` : 'Code copied'}
          </p>
        )}
      </main>
      <footer className="manager-tools icon-bar">
        <IconButton label="Command palette (Ctrl/Command K)" size="sm" onClick={() => setPaletteOpen(true)}>
          <CommandLineIcon width={19} height={19} />
        </IconButton>
        <IconButton label="Lock vault" size="sm" onClick={lockVault}>
          <LockClosedIcon width={19} height={19} />
        </IconButton>
      </footer>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
    </div>
  );
}
