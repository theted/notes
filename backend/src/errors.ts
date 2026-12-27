import type { NextFunction, Request, Response } from 'express';

// Thrown anywhere in a request to answer with this status and body. `message` in the extra part is
// meant for the person using the app.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly error: string,
    readonly extra: { message?: string; [key: string]: unknown } = {},
  ) {
    super(extra.message ?? error);
  }
}

const CLIENT_ERRORS: Record<number, string> = {
  400: "Couldn't read that request",
  413: 'That note is too large to save',
};

// Final error middleware (four arguments is how Express recognises it), which also gets what async
// routes throw. Mistakes in the request, like broken JSON or a body over the limit, keep their 4xx;
// everything else is a bare 500.
export const errorHandler = (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.error, ...err.extra });
  }
  const status = Number((err as { status?: unknown } | null)?.status);
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: CLIENT_ERRORS[status] ?? 'Bad request' });
  }
  console.error('Request failed:', err);
  res.status(500).json({ error: 'Internal server error' });
};
