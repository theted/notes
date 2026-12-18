import type { NextFunction, Request, RequestHandler, Response } from 'express';

// Express 4 ignores the promise an async route returns, so a rejection would go unhandled and can
// kill the process. This hands it to next() so the error middleware answers instead.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

// Final error middleware (four arguments is how Express recognises it)
export const errorHandler = (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  console.error('Request failed:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Internal server error' });
};
