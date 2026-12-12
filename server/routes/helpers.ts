import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { FeedFetchError } from '../security/ssrf.ts';
import type { ApiErrorPayload } from '../../src/shared/types.ts';

export function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: Record<string, string[] | string>
): void {
  const payload: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  };
  res.status(status).json(payload);
}

export function formatZodError(err: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || 'body';
    if (!out[key]) out[key] = [];
    out[key].push(issue.message);
  }
  return out;
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function handleRouteError(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    sendApiError(res, 400, 'VALIDATION_ERROR', 'Invalid request input.', formatZodError(err));
    return;
  }
  if (err instanceof FeedFetchError) {
    sendApiError(res, err.statusCode, err.code, err.message);
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    sendApiError(res, 400, 'INVALID_JSON', 'Malformed JSON request body.');
    return;
  }
  // Improved: two concurrent "add feed" requests for the same URL both pass the duplicate
  // pre-check; the loser hit UNIQUE(feed_url) and surfaced as a generic 500.
  if (
    err instanceof Error &&
    (err as Error & { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  ) {
    sendApiError(res, 409, 'DUPLICATE_FEED', 'You are already subscribed to this feed.');
    return;
  }
  // Improved: express.json() rejects oversized bodies with a 413 error object; it was
  // reported as a 500 before.
  if (err instanceof Error && (err as Error & { type?: string }).type === 'entity.too.large') {
    sendApiError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
    return;
  }
  console.error('[Feedline API Error]', err instanceof Error ? err.message : err);
  sendApiError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
}
