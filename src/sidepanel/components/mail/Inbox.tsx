import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  CheckIcon,
  InboxIcon,
  LinkIcon,
  PaperClipIcon,
  Square2StackIcon,
} from '@heroicons/react/16/solid';
import { useMail } from '@hooks/useMail';
import type { MailAccount, MailMessage, MailMessageDetail } from '@shared/types';
import { Button, IconButton, Spinner, EmptyState, cn } from '@shared/ui';
import { sendMessage } from '@shared/messages';
import { emailHtmlText, detectVerificationCode, mentionsVerificationCode } from '@shared/mail-codes';
import MailCode from './MailCode';

interface InboxProps {
  accountId: string;
  account: MailAccount;
  clearSeconds: number;
  onSelectMessage: (id: string) => void;
  onBack: () => void;
  onSites: () => void;
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return 'Now';
  if (diffMin < 60) return `${diffMin}m`;
  if (diffHour < 24) return `${diffHour}h`;
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function Inbox({ accountId, account, clearSeconds, onSelectMessage, onBack, onSites }: InboxProps) {
  const { getMessages, loading, error } = useMail();
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [detailCodes, setDetailCodes] = useState<Record<string, string | null>>({});
  const previews = useMemo(() => new Map(messages.map((message) => [
    message.id, detectVerificationCode(message.subject ?? '', message.intro ?? '', `${message.subject}
${message.intro}`),
  ])), [messages]);

  useEffect(() => {
    const candidates = messages.filter((message) => !previews.get(message.id)
      && !(message.id in detailCodes)
      && mentionsVerificationCode(`${message.subject} ${message.intro}`)).slice(0, 3);
    if (!candidates.length) return;
    let active = true;
    async function checkDetails() {
      const result: Record<string, string | null> = {};
      for (const candidate of candidates) {
        if (!active) return;
        try {
          const { message } = await sendMessage<{ message?: MailMessageDetail }>({
            type: 'MAIL_GET_MESSAGE', accountId, messageId: candidate.id,
          });
          result[candidate.id] = message ? detectVerificationCode(
            message.subject ?? '', message.text ?? '', ...(message.html ?? []).slice(0, 2).map(emailHtmlText)
          ) : null;
        } catch {
          result[candidate.id] = null;
        }
      }
      if (active) setDetailCodes((previous) => ({ ...previous, ...result }));
    }
    void checkDetails();
    return () => { active = false; };
  }, [accountId, messages, previews, detailCodes]);

  const fetchMessages = useCallback(async (pageNum: number = 1) => {
    const result = await getMessages(accountId, pageNum);
    if (pageNum === 1) {
      setMessages(result.messages);
      if (result.messages[0]?.id) {
        await sendMessage({ type: 'MAIL_MARK_SEEN', accountId, messageId: result.messages[0].id });
      }
    } else {
      setMessages((prev) => [...prev, ...result.messages]);
    }
    setTotal(result.total);
  }, [accountId, getMessages]);

  useEffect(() => {
    setMessages([]);
    setPage(1);
    setTotal(0);
    fetchMessages(1);
  }, [accountId, fetchMessages]);

  useEffect(() => {
    intervalRef.current = setInterval(() => {
      fetchMessages(1);
    }, 30_000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchMessages]);

  const handleRefresh = () => {
    setPage(1);
    fetchMessages(1);
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchMessages(nextPage);
  };

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(account.address);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    } catch { /* ignore */ }
  };

  const hasMore = messages.length < total;

  return (
    <div className="section-enter flex flex-col h-full">
      {/* Header */}
      <header className="flex shrink-0 items-center gap-2 px-4 py-4 sm:px-7">
        <IconButton label="Back to accounts" size="sm" onClick={onBack}>
          <ArrowLeftIcon width={17} height={17} />
        </IconButton>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-base font-semibold tracking-tight text-text sm:text-xl">{account.label || account.address}</h1>
            <button
              onClick={handleCopyAddress}
              className="flex-shrink-0 p-0.5 text-text-muted hover:text-text transition-colors duration-150"
              title="Copy address"
              aria-label="Copy address"
            >
              {copiedAddress ? (
                <CheckIcon width={12} height={12} className="text-accent" />
              ) : (
                <Square2StackIcon width={12} height={12} />
              )}
            </button>
          </div>
          {account.label && <p className="truncate text-xs text-text-secondary">{account.address}</p>}
          <p className="text-xs text-text-muted">{total} message{total !== 1 ? 's' : ''}</p>
        </div>

        <IconButton label="Inbox linked sites" size="sm" onClick={onSites}>
          <LinkIcon width={16} height={16} />
        </IconButton>
        <IconButton label="Refresh" size="sm" onClick={handleRefresh} disabled={loading}>
          <ArrowPathIcon width={15} height={15} className={cn(loading && 'animate-spin')} />
        </IconButton>
      </header>

      {/* Messages */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-7">
        {error && (
          <div className="mb-3 bg-danger-soft border border-border rounded-lg px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-danger flex-1">{error}</p>
              <Button size="sm" variant="danger" onClick={handleRefresh} disabled={loading}>
                Retry
              </Button>
            </div>
          </div>
        )}

        {!loading && messages.length === 0 ? (
          <EmptyState
            className="h-full"
            icon={<InboxIcon width={26} height={26} />}
            title="No messages yet"
            description="New mail lands here automatically. Send anything to this address to see it appear."
          />
        ) : (
          <div className="border-t border-border">
            {messages.map((msg) => {
              const code = previews.get(msg.id) ?? detailCodes[msg.id];
              return (
                <div key={msg.id} className="flex items-center border-b border-border hover:bg-surface-1">
                  <button
                    onClick={() => onSelectMessage(msg.id)}
                    className="min-w-0 flex-1 px-2 py-3 text-left transition-colors active:bg-surface-2"
                  >
                    <div className="flex items-start gap-2.5">
                      {/* Unread indicator */}
                      <div className="flex-shrink-0 mt-1.5">
                        {!msg.seen ? (
                          <div className="w-2 h-2 rounded-full bg-accent" />
                        ) : (
                          <div className="w-2 h-2" />
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <p className={cn('text-sm truncate', !msg.seen ? 'font-semibold text-text' : 'text-text-secondary')}>
                            {msg.from?.name || msg.from?.address || 'Unknown'}
                          </p>
                          <span className="flex-shrink-0 text-[11px] text-text-muted">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className={cn('text-sm truncate', !msg.seen ? 'font-medium text-text' : 'text-text-secondary')}>
                          {msg.subject || '(No subject)'}
                        </p>
                        {msg.intro && (
                          <p className="text-xs text-text-muted truncate mt-0.5">{msg.intro}</p>
                        )}
                      </div>

                      {msg.hasAttachments && (
                        <div className="flex-shrink-0 mt-1">
                          <PaperClipIcon width={12} height={12} className="text-text-muted" />
                        </div>
                      )}
                    </div>
                  </button>
                  {code && <MailCode code={code} clearSeconds={clearSeconds} />}
                </div>
              );
            })}

            {hasMore && (
              <div className="px-2 py-2">
                <Button variant="secondary" block onClick={handleLoadMore} disabled={loading}>
                  {loading ? 'Loading...' : `Load more (${messages.length}/${total})`}
                </Button>
              </div>
            )}
          </div>
        )}

        {loading && messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <Spinner size={22} />
          </div>
        )}
      </div>
    </div>
  );
}
