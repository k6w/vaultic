import { CheckIcon, KeyIcon } from '@heroicons/react/16/solid';
import { useCopyFeedback } from '@hooks/useCopyFeedback';
import { Button } from '@shared/ui';

export default function MailCode({ code, clearSeconds }: { code: string; clearSeconds: number }) {
  const { copy, copied } = useCopyFeedback(code, clearSeconds);

  return (
    <Button
      variant="secondary"
      size="sm"
      className="shrink-0"
      title="Copy verification code"
      aria-label={`Copy verification code ${code}`}
      onClick={copy}
    >
      {copied ? <CheckIcon width={15} height={15} className="text-success" /> : <KeyIcon width={15} height={15} />}
      <span className="font-mono">{code}</span>
      <span className="sr-only" role="status">{copied && 'Verification code copied'}</span>
    </Button>
  );
}
