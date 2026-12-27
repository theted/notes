import type { Request } from 'express';
import type { z } from 'zod';
import { HttpError } from '../errors.js';

// Reading what a request brings, or answering 400

export const noteId = (req: Request): number => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) throw new HttpError(400, 'Invalid id');
  return id;
};

export const body = <Schema extends z.ZodType>(req: Request, schema: Schema): z.infer<Schema> => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, 'Invalid payload', { details: parsed.error.flatten() });
  }
  return parsed.data;
};

// For a note that isn't there, or is in somebody else's notebook: the two look the same from outside
export const found = <T>(value: T | null | undefined): T => {
  if (value == null) throw new HttpError(404, 'Not found');
  return value;
};
