import type { NextFunction, Request, RequestHandler, Response } from 'express';

// Express 4 ignores the promise an async route returns, so a rejection would go unhandled and can
// kill the process. This hands it to next() so the error middleware answers instead.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

// Thrown by a route to answer with this status; `message` is meant for the person using the app
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly error: string,
    message: string,
  ) {
    super(message);
  }
}

const CLIENT_ERRORS: Record<number, string> = {
  400: "Couldn't read that request",
  413: 'That note is too large to save',
};

// Final error middleware (four arguments is how Express recognises it). Mistakes in the request,
// like broken JSON or a body over the limit, keep their 4xx; everything else is a bare 500.
export const errorHandler = (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.error, message: err.message });
  }
  const status = Number((err as { status?: unknown } | null)?.status);
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: CLIENT_ERRORS[status] ?? 'Bad request' });
  }
  console.error('Request failed:', err);
  res.status(500).json({ error: 'Internal server error' });
};
