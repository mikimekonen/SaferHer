import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function LoadingPanel({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-stone-200 bg-white p-8 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-teal-700" aria-hidden="true" />
      <p className="text-sm text-slate-600">{message}</p>
    </div>
  );
}

export function EmptyPanel({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center">
      <Inbox className="h-7 w-7 text-slate-400" aria-hidden="true" />
      <h4 className="text-base font-semibold text-slate-900">{title}</h4>
      <p className="max-w-md text-sm text-slate-600">{description}</p>
    </div>
  );
}

export function ErrorPanel({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <Alert tone="danger" className="flex items-start justify-between gap-4">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
        <p>{message}</p>
      </div>
      {onRetry && retryLabel ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </Alert>
  );
}
