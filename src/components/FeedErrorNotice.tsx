import React from 'react';
import { AlertTriangle, Loader2, RefreshCw, Search } from 'lucide-react';
import { ApiClientError } from '../lib/api';
import { explainFeedError } from '../lib/feedErrors';
import { formatRelativeTime } from '../lib/format';
import { useRediscoverFeed } from '../lib/queries';
import type { Source } from '../shared/types';

interface FeedErrorNoticeProps {
  source: Source;
  isRetrying: boolean;
  onRetry: () => void;
}

const linkBtn =
  'inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline';

/**
 * Plain-language explanation of a failing feed, with Retry and "find new address" actions.
 * When either action succeeds the source's error clears and the parent stops rendering this.
 */
export const FeedErrorNotice: React.FC<FeedErrorNoticeProps> = ({ source, isRetrying, onRetry }) => {
  const rediscover = useRediscoverFeed();
  const explanation = explainFeedError(source);
  const busy = isRetrying || rediscover.isPending;

  const rediscoverError = rediscover.isError
    ? rediscover.error instanceof ApiClientError
      ? rediscover.error.message
      : 'Could not look for a new feed address.'
    : null;

  return (
    <div
      role="group"
      aria-label={`Problem with ${source.title}`}
      className="mt-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2.5 text-xs text-[var(--status-warning-text)]"
    >
      <p className="flex items-start gap-2 font-medium">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{explanation.title}</span>
      </p>
      <p className="mt-1 pl-5.5 opacity-90">{explanation.hint}</p>
      <p className="mt-1 pl-5.5 opacity-70">
        {source.consecutiveFailures > 1 ? `Failed ${source.consecutiveFailures} times in a row. ` : ''}
        Last successful update: {formatRelativeTime(source.lastFetchedAt)}.
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-5.5">
        <button type="button" onClick={onRetry} disabled={busy} className={linkBtn}>
          <RefreshCw className={`h-3 w-3 ${isRetrying ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isRetrying ? 'Retrying…' : 'Retry now'}
        </button>
        {explanation.suggestRediscover && (
          <button
            type="button"
            onClick={() => rediscover.mutate(source.id)}
            disabled={busy}
            className={linkBtn}
          >
            {rediscover.isPending ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Search className="h-3 w-3" aria-hidden="true" />
            )}
            {rediscover.isPending ? 'Looking…' : 'Find new feed address'}
          </button>
        )}
      </div>

      <details className="mt-1.5 pl-5.5 opacity-70">
        <summary className="cursor-pointer select-none">Technical details</summary>
        <p className="mt-1 break-all font-mono text-[11px]">
          {source.lastErrorCode ? `${source.lastErrorCode}: ` : ''}
          {source.lastError}
          <br />
          {source.feedUrl}
        </p>
      </details>

      {rediscoverError && (
        <p role="alert" className="mt-1.5 pl-5.5">
          {rediscoverError}
        </p>
      )}
    </div>
  );
};
