import { Router, type Response } from 'express';
import { z } from 'zod';
import { listPersonas, loadPersona, probeOpenAICached, remixContent } from '../ai.js';
import { requirePassword } from '../auth.js';
import { REMIX_MAX_CHARS } from '../constants.js';
import { HttpError } from '../errors.js';
import { getNote, remixNoteContent, restoreOriginal } from '../notes.js';
import {
  REMIX_DAILY_LIMIT,
  refundRemix,
  remixSubjects,
  takeRemix,
  type RemixQuota,
} from '../remixQuota.js';
import { body, found, noteId } from './input.js';

const RemixSchema = z.object({ persona: z.string().min(1) });

// Takes one remix from today's allowance, or answers 429
const takeQuota = async (subjects: string[], res: Response): Promise<RemixQuota> => {
  let quota: RemixQuota;
  try {
    quota = await takeRemix(subjects);
  } catch (e) {
    console.error('Remix quota check failed:', e);
    throw new HttpError(503, "Couldn't check today's remix allowance");
  }
  res.set({
    'X-RateLimit-Limit': String(REMIX_DAILY_LIMIT),
    'X-RateLimit-Remaining': String(quota.remaining),
  });
  if (!quota.ok) {
    res.set('Retry-After', String(quota.resetIn));
    throw new HttpError(429, 'Daily remix limit reached', {
      message: `You've reached today's limit of ${REMIX_DAILY_LIMIT} remixes. It resets at midnight UTC.`,
    });
  }
  return quota;
};

export const remixRouter = Router();

remixRouter.get('/personas', (_req, res) => {
  res.json(listPersonas());
});

// Calls OpenAI to see if it answers, so it takes a password
remixRouter.get('/ai/health', requirePassword, async (_req, res) => {
  const result = await probeOpenAICached();
  if (result.ok) return res.json(result);
  console.error('AI health check failed:', result.error);
  res.status(500).json({ ok: false, error: 'The AI service is not available' });
});

remixRouter.post('/notes/:id/remix', requirePassword, async (req, res) => {
  const id = noteId(req);
  const { persona } = body(req, RemixSchema);
  if (!loadPersona(persona)) throw new HttpError(400, 'Unknown persona');
  const { content } = found(await getNote(id, req.userId));
  if (!content.trim()) {
    throw new HttpError(400, 'Nothing to remix', { message: 'This note is empty.' });
  }
  if (content.length > REMIX_MAX_CHARS) {
    const [max, length] = [REMIX_MAX_CHARS, content.length].map((n) => n.toLocaleString('en'));
    throw new HttpError(413, 'Note too long to remix', {
      message: `Only notes up to ${max} characters can be remixed. This one has ${length}.`,
    });
  }

  const subjects = remixSubjects(req.userId, req.ip);
  const quota = await takeQuota(subjects, res);
  let updated;
  try {
    const remixed = await remixContent(content, persona);
    // The pre-remix text is kept server-side (original_content), so "Original" survives a reload
    updated = await remixNoteContent(id, remixed, req.userId, content);
    if (!updated) throw new Error('Failed to update');
  } catch (e) {
    await refundRemix(subjects, quota.day).catch((err) =>
      console.error('Remix refund failed:', err),
    );
    res.set('X-RateLimit-Remaining', String(quota.remaining + 1));
    // What the provider says about an error is for the log; the browser only learns that it failed
    console.error('Remix failed:', e instanceof Error ? e.message : e);
    throw new HttpError(500, 'Remix failed');
  }
  if ('conflict' in updated) {
    throw new HttpError(409, 'Note changed', {
      message: "You edited this note while it was being remixed, so the remix wasn't saved.",
      note: updated.current,
    });
  }
  res.json(updated);
});

// Puts back the text from before the remixes (kept in original_content)
remixRouter.post('/notes/:id/restore-original', requirePassword, async (req, res) => {
  const id = noteId(req);
  found(await getNote(id, req.userId));
  const restored = await restoreOriginal(id, req.userId);
  if (!restored) throw new HttpError(409, 'No original to restore');
  res.json(restored);
});
