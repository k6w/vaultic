import { useState, useCallback } from 'react';
import { EnvelopeIcon, PlusIcon } from '@heroicons/react/16/solid';
import type { MailAccount, VaultData } from '@shared/types';
import { useMail } from '@hooks/useMail';
import { Button, EmptyState } from '@shared/ui';
import MailAccountList from './MailAccountList';
import Inbox from './Inbox';
import MessageViewer from './MessageViewer';
import PageHeading from '../PageHeading';
import CreateMailAccount from './CreateMailAccount';
import InboxSitesDialog from './InboxSitesDialog';

type MailView = 'accounts' | 'inbox' | 'message';

export default function MailTab({ vault, refetch }: { vault: VaultData | null; refetch: () => void }) {
  const { deleteAccount } = useMail();
  const mailAccounts = vault?.mailAccounts ?? [];

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [sitesAccount, setSitesAccount] = useState<MailAccount | null>(null);

  const selectedAccount = mailAccounts.find((a) => a.id === selectedAccountId) ?? null;

  // Determine which view to show
  let view: MailView = 'accounts';
  if (selectedAccountId && selectedMessageId) view = 'message';
  else if (selectedAccountId) view = 'inbox';

  const handleSelectAccount = useCallback((id: string) => {
    setSelectedAccountId(id);
    setSelectedMessageId(null);
  }, []);

  const handleSelectMessage = useCallback((id: string) => {
    setSelectedMessageId(id);
  }, []);

  const handleBackToAccounts = useCallback(() => {
    setSelectedAccountId(null);
    setSelectedMessageId(null);
  }, []);

  const handleBackToInbox = useCallback(() => {
    setSelectedMessageId(null);
  }, []);

  const handleDeleteAccount = useCallback(async (id: string) => {
    const success = await deleteAccount(id);
    if (success) {
      if (selectedAccountId === id) {
        setSelectedAccountId(null);
        setSelectedMessageId(null);
      }
      refetch();
    }
  }, [deleteAccount, selectedAccountId, refetch]);

  const handleAccountCreated = useCallback(() => {
    refetch();
  }, [refetch]);

  return (
    <div className="flex flex-col h-full">
      {/* Account List View */}
      {view === 'accounts' && (
        <>
          <PageHeading
            title="Temporary email"
            description={`${mailAccounts.length} ${mailAccounts.length === 1 ? 'inbox' : 'inboxes'}`}
            action={
              <Button size="sm" onClick={() => setShowCreateModal(true)}>
                <PlusIcon width={15} height={15} /> New inbox
              </Button>
            }
          />

          {mailAccounts.length ? (
            <MailAccountList
              accounts={mailAccounts}
              selectedId={selectedAccountId}
              onSelect={handleSelectAccount}
              onDelete={handleDeleteAccount}
            onSites={setSitesAccount}
            />
          ) : (
            <EmptyState
              className="min-h-0 flex-1"
              icon={<EnvelopeIcon width={24} height={24} />}
              title="No inboxes yet"
            />
          )}
          <p className="pb-3 text-center text-[10px] text-text-muted">Inbox service provided by <a className="underline" href="https://mail.tm" target="_blank" rel="noreferrer">mail.tm</a></p>
        </>
      )}

      {/* Inbox View */}
      {view === 'inbox' && selectedAccount && (
        <Inbox
          accountId={selectedAccountId!}
          account={selectedAccount}
          clearSeconds={vault?.settings.clipboardClearSeconds ?? 0}
          onSelectMessage={handleSelectMessage}
          onSites={() => setSitesAccount(selectedAccount)}
          onBack={handleBackToAccounts}
        />
      )}

      {/* Message View */}
      {view === 'message' && (
        <MessageViewer
          accountId={selectedAccountId!}
          messageId={selectedMessageId!}
          onBack={handleBackToInbox}
        />
      )}

      {sitesAccount && <InboxSitesDialog account={sitesAccount} onChanged={refetch} onClose={() => setSitesAccount(null)} />}

      {/* Create Account Modal */}
      {showCreateModal && (
        <CreateMailAccount
          onClose={() => setShowCreateModal(false)}
          onCreated={handleAccountCreated}
        />
      )}
    </div>
  );
}
