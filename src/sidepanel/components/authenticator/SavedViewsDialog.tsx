import { useState } from 'react';
import { sendMessage } from '@shared/messages';
import type { AccountViewFilter, Folder, SavedView } from '@shared/types';
import { Button, Input, Modal } from '@shared/ui';

export default function SavedViewsDialog({
  views,
  folders,
  filter,
  onApply,
  onChanged,
  onClose,
}: {
  views: SavedView[];
  folders: Folder[];
  filter: AccountViewFilter;
  onApply: (view: SavedView) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<SavedView>({ ...filter, id: crypto.randomUUID(), name: '' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(remove = false) {
    setPending(true);
    setError('');
    try {
      const result = await sendMessage<{ success?: boolean; error?: string }>(remove
        ? { type: 'DELETE_ACCOUNT_VIEW', viewId: draft.id }
        : { type: 'SAVE_ACCOUNT_VIEW', view: draft });
      if (!result.success) throw new Error(result.error ?? 'Could not update the view');
      onChanged();
      if (remove) setDraft({ ...filter, id: crypto.randomUUID(), name: '' });
      else {
        onApply({ ...draft, name: draft.name.trim(), query: draft.query.trim() });
        onClose();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update the view');
    } finally {
      setPending(false);
    }
  }

  const editing = views.some((view) => view.id === draft.id);

  return (
    <Modal open onClose={onClose} title="Saved views">
      <div className="space-y-4">
        {views.length > 0 && (
          <ul className="divide-y divide-border">
            {views.map((view) => (
              <li key={view.id} className="flex justify-between gap-2">
                <Button variant="ghost" className="min-w-0 justify-start" onClick={() => { onApply(view); onClose(); }}>
                  <span className="truncate">{view.name}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setDraft(view); setError(''); }} aria-label={`Edit view ${view.name}`}>Edit</Button>
              </li>
            ))}
          </ul>
        )}
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <h3 className="text-sm font-medium">{editing ? 'Edit saved view' : 'Save a view'}</h3>
          <Input aria-label="View name" placeholder="View name" maxLength={60} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <Input aria-label="View search" placeholder="Name, email or tag" value={draft.query} onChange={(event) => setDraft({ ...draft, query: event.target.value })} />
          <select aria-label="View folder" className="w-full rounded-md border border-border bg-surface-1 p-2 text-sm" value={draft.folder} onChange={(event) => setDraft({ ...draft, folder: event.target.value })}>
            <option value="all">All folders</option>
            <option value="none">Ungrouped</option>
            {draft.folder !== 'all' && draft.folder !== 'none' && !folders.some((folder) => folder.id === draft.folder)
              && <option value={draft.folder}>Deleted folder</option>}
            {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-accent" checked={draft.pinnedOnly} onChange={(event) => setDraft({ ...draft, pinnedOnly: event.target.checked })} />
            Pinned only
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            {editing && <Button variant="danger" size="sm" disabled={pending} onClick={() => void submit(true)}>Delete view</Button>}
            <Button type="submit" size="sm" disabled={pending || !draft.name.trim()}>Save view</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
