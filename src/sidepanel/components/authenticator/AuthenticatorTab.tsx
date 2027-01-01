import { useState, useMemo, useCallback, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Bars3Icon,
  BookmarkIcon,
  Square2StackIcon,
  CheckBadgeIcon,
  ChevronUpDownIcon,
  FolderIcon,
  PlusIcon,
  QueueListIcon,
  ShieldCheckIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/16/solid';
import { PinIcon } from '@shared/ui/VaultIcons';
import type { useSmartCopy } from '@hooks/useSmartCopy';
import { useTotp } from '@hooks/useTotp';
import { sendMessage } from '@shared/messages';
import { filterAccounts, findDuplicates } from '@shared/accounts';
import type { TwoFactorAccount, ListDensity, VaultData, AccountViewFilter, SavedView } from '@shared/types';
import { Button, IconButton, EmptyState, Tooltip, cn } from '@shared/ui';
import SearchBar from '../../../popup/components/SearchBar';
import AccountRow from './AccountRow';
import AccountForm from './AccountForm';
import FolderManager from './FolderManager';
import ReorderModal from './ReorderModal';
import QrModal from './QrModal';
import PageHeading from '../PageHeading';
import ConfirmDialog from '../ConfirmDialog';
import DuplicateReview from './DuplicateReview';
import LinkedSitesDialog from './LinkedSitesDialog';
import SavedViewsDialog from './SavedViewsDialog';

type FolderFilter = 'all' | 'none' | string;

export default function AuthenticatorTab({
  vault, refetch, smartCopy, filter, setFilter, applyView,
}: {
  vault: VaultData | null;
  refetch: () => void;
  smartCopy: ReturnType<typeof useSmartCopy>;
  filter: AccountViewFilter;
  setFilter: (filter: AccountViewFilter) => void;
  applyView: (view: SavedView) => void;
}) {
  const accounts = vault?.accounts ?? [];
  const folders = useMemo(
    () => [...(vault?.folders ?? [])].sort((a, b) => a.order - b.order),
    [vault?.folders]
  );
  const density: ListDensity = vault?.settings?.listDensity ?? 'comfortable';
  const codes = useTotp(accounts);

  const search = filter.query;
  const folderFilter = filter.pinnedOnly && filter.folder === 'all' ? 'pinned' : filter.folder;
  const setSearch = (query: string) => {
    smartCopy.cancel();
    setFilter({ ...filter, query });
  };
  const setFolderFilter = (folder: string) => {
    smartCopy.cancel();
    setFilter({ ...filter, folder: folder === 'pinned' ? 'all' : folder, pinnedOnly: folder === 'pinned' });
  };
  const [reviewDuplicates, setReviewDuplicates] = useState(false);
  const [sitesAccount, setSitesAccount] = useState<TwoFactorAccount | null>(null);
  const [showViews, setShowViews] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TwoFactorAccount | undefined>();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showFolders, setShowFolders] = useState(false);
  const [showReorder, setShowReorder] = useState(false);
  const [qrAccount, setQrAccount] = useState<TwoFactorAccount | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const visible = useMemo(() => filterAccounts(accounts, filter), [accounts, filter]);
  const duplicateCount = useMemo(() => findDuplicates(accounts).length, [accounts]);
  const matchingView = vault?.savedViews?.find((view) =>
    view.query === filter.query && view.folder === filter.folder && view.pinnedOnly === filter.pinnedOnly
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const rowHeight = density === 'compact' ? 54 : 67;
  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });

  const persist = useCallback(
    (updater: (a: TwoFactorAccount) => TwoFactorAccount, ids: string[]) => {
      const updated = accounts.filter((a) => ids.includes(a.id)).map(updater);
      return sendMessage({ type: 'BULK_UPDATE_ACCOUNTS', accounts: updated }).then(refetch);
    },
    [accounts, refetch]
  );

  const togglePin = useCallback(
    (a: TwoFactorAccount) =>
      sendMessage({
        type: 'UPDATE_ACCOUNT',
        account: { ...a, pinned: !a.pinned, updatedAt: Date.now() },
      }).then(refetch),
    [refetch]
  );

  const setDensity = (d: ListDensity) =>
    sendMessage({ type: 'UPDATE_SETTINGS', settings: { listDensity: d } }).then(refetch);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const handleDelete = async (id: string) => {
    await sendMessage({ type: 'DELETE_ACCOUNT', accountId: id });
    setDeletingId(null);
    refetch();
  };

  const bulkDelete = async () => {
    await sendMessage({ type: 'BULK_DELETE_ACCOUNTS', accountIds: [...selected] });
    setBulkDeleteOpen(false);
    exitSelect();
    refetch();
  };

  const bulkMove = async (folderId: string | undefined) => {
    await persist((a) => ({ ...a, folderId, updatedAt: Date.now() }), [...selected]);
    exitSelect();
  };

  const bulkPin = async () => {
    await persist((a) => ({ ...a, pinned: true, updatedAt: Date.now() }), [...selected]);
    exitSelect();
  };

  const handleSave = () => {
    setShowForm(false);
    setEditingAccount(undefined);
    refetch();
  };

  const chips: { key: FolderFilter; label: string; color?: string }[] = [
    { key: 'all', label: 'All' },
    ...(folderFilter === 'pinned' || accounts.some((account) => account.pinned) ? [{ key: 'pinned', label: 'Pinned' }] : []),
    ...folders.map((f) => ({ key: f.id, label: f.name, color: f.color })),
    ...(accounts.some((a) => !a.folderId) ? [{ key: 'none' as const, label: 'Ungrouped' }] : []),
  ];

  return (
    <div className="flex h-full flex-col">
      <PageHeading
        title="Authenticator"
        description={`${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}`}
        action={
          <Button size="sm" onClick={() => {
            setEditingAccount(undefined);
            setShowForm(true);
          }}>
            <PlusIcon width={15} height={15} /> Add account
          </Button>
        }
      />

      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 pb-3 sm:px-7">
        <div className="min-w-[145px] flex-1">
          <SearchBar
            value={search}
            onChange={setSearch}
            onCopyFirst={visible[0] && !selectMode ? () => void smartCopy.copy(visible[0]) : undefined}
            onCancelCopy={smartCopy.state?.kind === 'waiting' ? smartCopy.cancel : undefined}
          />
        </div>
        <div className="icon-bar">
          <Tooltip label={density === 'compact' ? 'Comfortable' : 'Compact'} side="bottom">
            <IconButton
              label="Toggle density"
              size="sm"
              onClick={() => setDensity(density === 'compact' ? 'comfortable' : 'compact')}
            >
              {density === 'compact' ? <QueueListIcon width={17} height={17} /> : <Bars3Icon width={17} height={17} />}
            </IconButton>
          </Tooltip>
          <Tooltip label="Select" side="bottom">
            <IconButton
              label="Select accounts"
              size="sm"
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              className={selectMode ? 'text-accent' : ''}
            >
              <CheckBadgeIcon width={17} height={17} />
            </IconButton>
          </Tooltip>
          <Tooltip label="Reorder" side="bottom">
            <IconButton label="Reorder accounts" size="sm" onClick={() => setShowReorder(true)}>
              <ChevronUpDownIcon width={17} height={17} />
            </IconButton>
          </Tooltip>
          <Tooltip label="Folders" side="bottom">
            <IconButton label="Manage folders" size="sm" onClick={() => setShowFolders(true)}>
              <FolderIcon width={17} height={17} />
            </IconButton>
          </Tooltip>

        </div>
      </div>

      <div className="flex flex-wrap gap-1 px-4 pb-2 sm:px-7">
        <Button size="sm" variant="ghost" aria-label="Saved views" onClick={() => setShowViews(true)}>
          <BookmarkIcon width={15} height={15} /> {matchingView?.name ?? 'Saved views'}
        </Button>
        {duplicateCount > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setReviewDuplicates(true)}>
            <Square2StackIcon width={15} height={15} /> Review duplicates
          </Button>
        )}
      </div>
      {smartCopy.state?.kind === 'error' && <p role="alert" className="px-4 pb-2 text-xs text-danger sm:px-7">{smartCopy.state.message}</p>}

      {/* Folder chips */}
      {chips.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto px-4 mb-2 no-scrollbar sm:px-7">
          {chips.map((c) => (
            <button
              key={c.key}
              aria-pressed={folderFilter === c.key}
              onClick={() => setFolderFilter(c.key)}
              className={cn(
                'flex flex-shrink-0 items-center gap-1.5 border-b px-2 py-2 text-xs font-medium transition-colors',
                folderFilter === c.key
                  ? 'border-text text-text'
                  : 'border-transparent text-text-muted hover:text-text'
              )}
            >
              {c.color && (
                <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
              )}
              {c.label}
            </button>
          ))}
        </div>
      )}

      {/* Bulk action bar */}
      {selectMode && selected.size > 0 && (
        <div className="mx-4 mb-2 flex flex-wrap items-center gap-2 sm:mx-7 rounded-lg border border-border bg-surface-2 px-3 py-2 animate-fade-in">
          <span className="text-xs font-medium text-text">{selected.size} selected</span>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={bulkPin}>
            <PinIcon width={14} height={14} /> Pin
          </Button>
          <select
            className="field-well h-8 rounded-md border border-border bg-surface-1 px-2 text-xs text-text focus:outline-none focus:ring-2 focus:ring-accent/40"
            value=""
            onChange={(e) => bulkMove(e.target.value || undefined)}
          >
            <option value="" disabled>
              Move to…
            </option>
            <option value="">Ungrouped</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <Button size="sm" variant="ghost" onClick={() => setBulkDeleteOpen(true)}>
            <TrashIcon width={14} height={14} className="text-danger" />
          </Button>
          <IconButton label="Clear selection" size="sm" onClick={exitSelect}>
            <XMarkIcon width={15} height={15} />
          </IconButton>
        </div>
      )}

      {/* List (virtualized) */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-7">
        {visible.length === 0 ? (
          <EmptyState
            className="h-full"
            icon={<ShieldCheckIcon width={26} height={26} />}
            title={search || folderFilter !== 'all' ? 'No matches' : 'No accounts yet'}
            action={
              !search &&
              folderFilter === 'all' && (
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingAccount(undefined);
                    setShowForm(true);
                  }}
                >
                  <PlusIcon width={15} height={15} /> Add account
                </Button>
              )
            }
          />
        ) : (
          <div className="account-ledger border-t border-border" style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const account = visible[vi.index];
              return (
                <div
                  key={account.id}
                  ref={virtualizer.measureElement}
                  data-index={vi.index}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vi.start}px)`,
                  }}
                >
                  <AccountRow
                    account={account}
                    code={codes.get(account.id) ?? '------'}
                    density={density}
                    smartCopy={smartCopy}
                    onSites={setSitesAccount}
                    selectMode={selectMode}
                    selected={selected.has(account.id)}
                    onToggleSelect={toggleSelect}
                    onEdit={(a) => {
                      setEditingAccount(a);
                      setShowForm(true);
                    }}
                    onDelete={setDeletingId}
                    onTogglePin={togglePin}
                    onShowQr={setQrAccount}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      {sitesAccount && <LinkedSitesDialog account={sitesAccount} onChanged={refetch} onClose={() => setSitesAccount(null)} />}
      {reviewDuplicates && <DuplicateReview accounts={accounts} onChanged={refetch} onClose={() => setReviewDuplicates(false)} />}
      {showViews && (
        <SavedViewsDialog views={vault?.savedViews ?? []} folders={folders} filter={filter} onApply={applyView}
          onChanged={refetch} onClose={() => setShowViews(false)} />
      )}
      {showForm && (
        <AccountForm
          account={editingAccount}
          folders={folders}
          onSave={handleSave}
          onClose={() => {
            setShowForm(false);
            setEditingAccount(undefined);
          }}
        />
      )}
      {showFolders && (
        <FolderManager folders={folders} onChanged={refetch} onClose={() => setShowFolders(false)} />
      )}
      {showReorder && (
        <ReorderModal
          accounts={accounts}
          onSaved={() => {
            setShowReorder(false);
            refetch();
          }}
          onClose={() => setShowReorder(false)}
        />
      )}
      {qrAccount && <QrModal account={qrAccount} onClose={() => setQrAccount(null)} />}
      {deletingId && (
        <ConfirmDialog
          title="Delete account?"
          description="This can't be undone. Make sure you can still sign in another way."
          confirmLabel="Delete"
          danger
          onConfirm={() => handleDelete(deletingId)}
          onClose={() => setDeletingId(null)}
        />
      )}
      {bulkDeleteOpen && (
        <ConfirmDialog
          title={`Delete ${selected.size} accounts?`}
          description="This can't be undone."
          confirmLabel="Delete all"
          danger
          onConfirm={bulkDelete}
          onClose={() => setBulkDeleteOpen(false)}
        />
      )}
    </div>
  );
}
