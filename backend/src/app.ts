import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { requirePassword } from './auth.js';
import { requestLog } from './requestLog.js';
import { plainText } from './text.js';
import type { Note } from './types.js';
import {
  createNote,
  deleteNote,
  getNote,
  listNotes,
  remixNoteContent,
  restoreOriginal,
  searchNotes,
  updateNote,
} from './notes.js';
import { remixContent, listPersonas, loadPersona, probeOpenAICached } from './ai.js';
import { REMIX_MAX_CHARS } from './constants.js';
import { asyncHandler, errorHandler } from './asyncHandler.js';
import {
  REMIX_DAILY_LIMIT,
  refundRemix,
  remixSubjects,
  takeRemix,
  type RemixQuota,
} from './remixQuota.js';

export const app = express();
// Proxies in front of the API whose X-Forwarded-For to believe, so req.ip is the real client. On
// the box that's 2: host nginx and the frontend's nginx (docker-compose.yml). 0 trusts none.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
app.disable('x-powered-by');
app.use(requestLog);
// The app and the API share an origin (Vite and nginx both proxy /api), so other sites get no
// access unless CORS_ORIGIN lists them, comma-separated
const corsOrigins = (process.env.CORS_ORIGIN ?? '').split(',').filter(Boolean);
if (corsOrigins.length) {
  app.use(
    cors({ origin: corsOrigins, exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining'] }),
  );
}
// Everything here is somebody's private notes: no copies in browser or proxy caches
app.use('/api', (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Auth handshake: returns or creates user from password
app.get('/api/auth', requirePassword, (req, res) => {
  // isNew: nobody had used this password before, so it opened an empty notebook
  res.json({ ok: true, userId: req.userId, isNew: req.isNewNotebook });
});

const MAX_QUERY_LENGTH = 200;
const PREVIEW_CHARS = 180;
const PREVIEW_SOURCE_CHARS = 2_000;

app.get(
  '/api/notes',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const q = (typeof req.query.q === 'string' ? req.query.q : '')
      .trim()
      .slice(0, MAX_QUERY_LENGTH);
    const hits: { note: Note; snippet?: string; terms?: string[] }[] = q
      ? await searchNotes(q, userId)
      : (await listNotes(userId)).map((note) => ({ note }));
    // Send lightweight list payload with excerpt
    const toExcerpt = (md: string): string => {
      if (!md) return '';
      let src = md;
      // Strip raw HTML blocks for safety
      src = src.replace(/<[^>]+>/g, '');
      // Convert images to alt text
      src = src.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
      // Links: keep text
      src = src.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

      // Identify fenced code blocks
      type Block = { type: 'code' | 'text'; content: string; lang?: string };
      const blocks: Block[] = [];
      const fenceRe = /```([\w-]*)\n([\s\S]*?)```/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = fenceRe.exec(src))) {
        const [full, lang, body] = match;
        if (match.index > lastIndex) {
          blocks.push({ type: 'text', content: src.slice(lastIndex, match.index) });
        }
        blocks.push({ type: 'code', content: body, lang: lang || undefined });
        lastIndex = match.index + full.length;
      }
      if (lastIndex < src.length) {
        blocks.push({ type: 'text', content: src.slice(lastIndex) });
      }

      // Build excerpt paragraphs while allowing an early/short code block
      const paras: string[] = [];
      const MAX_PARAS = 15;
      const ALLOW_CODE_WITHIN_PARAS = 6; // allow keeping a code block if it appears within the first N paragraphs
      const MAX_CODE_LINES = 80; // skip overly long code blocks
      let paraCount = 0;
      let seenCode = false;

      const pushText = (t: string) => {
        const chunks = t
          .split(/\n{2,}/) // paragraphs by blank lines
          .map((s) => s.trim())
          .filter(Boolean);
        for (const chunk of chunks) {
          // soft-trim overly long list of bullets/numbers: keep first 20 lines
          const lines = chunk.split(/\n/);
          const trimmed = lines.length > 20 ? lines.slice(0, 20).join('\n') + '\n…' : chunk;
          paras.push(trimmed);
          paraCount++;
          if (paraCount >= MAX_PARAS) return true;
        }
        return false;
      };

      for (const b of blocks) {
        if (paraCount >= MAX_PARAS) break;
        if (b.type === 'text') {
          if (pushText(b.content)) break;
        } else if (b.type === 'code') {
          const codeLines = b.content.replace(/\s+$/, '').split(/\n/);
          const shortEnough = codeLines.length <= MAX_CODE_LINES;
          const earlyEnough = paraCount <= ALLOW_CODE_WITHIN_PARAS;
          if (!seenCode && shortEnough && earlyEnough) {
            seenCode = true;
            paras.push(['```' + (b.lang || ''), ...codeLines, '```'].join('\n'));
            paraCount++;
          } else {
            // skip or replace with ellipsis if it's early but too long
            if (!seenCode && earlyEnough) {
              paras.push('`…code omitted…`');
              paraCount++;
            }
          }
        }
      }

      const excerptMd = paras.join('\n\n').trim();
      // As a guard, cap total characters
      const MAX_CHARS = 4000;
      return excerptMd.length > MAX_CHARS
        ? excerptMd.slice(0, MAX_CHARS).trimEnd() + '…'
        : excerptMd;
    };
    // ?brief=1 leaves out the long markdown excerpts, for a list that shows one line per note
    const brief = req.query.brief === '1';
    // Search results also say what matched: the text around it, and the words to mark
    const items = hits.map(({ note, ...match }) => ({
      id: note.id,
      title: note.title,
      ...(brief ? {} : { excerpt: toExcerpt(note.content) }),
      preview: plainText(note.content.slice(0, PREVIEW_SOURCE_CHARS)).slice(0, PREVIEW_CHARS),
      updatedAt: note.updatedAt,
      ...match,
    }));
    res.json(items);
  }),
);

app.get(
  '/api/notes/:id',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const note = await getNote(id, userId);
    if (!note) return res.status(404).json({ error: 'Not found' });
    res.json(note);
  }),
);

// List personas for UI convenience
app.get('/api/personas', (_req, res) => {
  res.json(listPersonas());
});

// AI connectivity health check (calls OpenAI). Protected to avoid abuse.
app.get(
  '/api/ai/health',
  requirePassword,
  asyncHandler(async (_req, res) => {
    const result = await probeOpenAICached();
    if (result.ok) return res.json(result);
    console.error('AI health check failed:', result.error);
    return res.status(500).json({ ok: false, error: 'The AI service is not available' });
  }),
);

const NoteSchema = z.object({ title: z.string().min(1), content: z.string().default('') });
// baseUpdatedAt: the updatedAt of the version being edited. If the note has changed since, the
// answer is a 409 with the current note, and nothing is overwritten.
const NoteUpdateSchema = NoteSchema.extend({ baseUpdatedAt: z.string().optional() });

app.post(
  '/api/notes',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const parse = NoteSchema.safeParse(req.body);
    if (!parse.success)
      return res.status(400).json({ error: 'Invalid payload', details: parse.error.flatten() });
    const note = await createNote(parse.data, userId);
    res.status(201).json(note);
  }),
);

app.put(
  '/api/notes/:id',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const parse = NoteUpdateSchema.safeParse(req.body);
    if (!parse.success)
      return res.status(400).json({ error: 'Invalid payload', details: parse.error.flatten() });
    const { baseUpdatedAt, ...input } = parse.data;
    const note = await updateNote(id, input, userId, baseUpdatedAt);
    if (!note) return res.status(404).json({ error: 'Not found' });
    if ('conflict' in note) {
      return res.status(409).json({
        error: 'Note changed',
        message: 'This note was changed somewhere else since you opened it.',
        note: note.current,
      });
    }
    res.json(note);
  }),
);

app.delete(
  '/api/notes/:id',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const ok = await deleteNote(id, userId);
    if (!ok) return res.status(404).json({ error: 'Not found' });
    res.status(204).end();
  }),
);

// AI Remix endpoint
app.post(
  '/api/notes/:id/remix',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const Schema = z.object({ persona: z.string().min(1) });
    const parse = Schema.safeParse(req.body);
    if (!parse.success)
      return res.status(400).json({ error: 'Invalid payload', details: parse.error.flatten() });
    if (!loadPersona(parse.data.persona)) return res.status(400).json({ error: 'Unknown persona' });
    const current = await getNote(id, userId);
    if (!current) return res.status(404).json({ error: 'Not found' });
    if (!current.content.trim())
      return res.status(400).json({ error: 'Nothing to remix', message: 'This note is empty.' });
    if (current.content.length > REMIX_MAX_CHARS)
      return res.status(413).json({
        error: 'Note too long to remix',
        message: `Only notes up to ${REMIX_MAX_CHARS.toLocaleString('en')} characters can be remixed. This one has ${current.content.length.toLocaleString('en')}.`,
      });
    const subjects = remixSubjects(userId, req.ip);
    let quota: RemixQuota;
    try {
      quota = await takeRemix(subjects);
    } catch (e) {
      console.error('Remix quota check failed:', e);
      return res.status(503).json({ error: "Couldn't check today's remix allowance" });
    }
    res.set({
      'X-RateLimit-Limit': String(REMIX_DAILY_LIMIT),
      'X-RateLimit-Remaining': String(quota.remaining),
    });
    if (!quota.ok) {
      res.set('Retry-After', String(quota.resetIn));
      return res.status(429).json({
        error: 'Daily remix limit reached',
        message: `You've reached today's limit of ${REMIX_DAILY_LIMIT} remixes. It resets at midnight UTC.`,
      });
    }
    try {
      const remixed = await remixContent(current.content, parse.data.persona);
      // The pre-remix text is kept server-side (original_content), so "Original" survives a reload
      const updated = await remixNoteContent(id, remixed, userId, current.content);
      if (!updated) throw new Error('Failed to update');
      if ('conflict' in updated) {
        return res.status(409).json({
          error: 'Note changed',
          message: "You edited this note while it was being remixed, so the remix wasn't saved.",
          note: updated.current,
        });
      }
      res.json(updated);
    } catch (e) {
      await refundRemix(subjects, quota.day).catch((err) =>
        console.error('Remix refund failed:', err),
      );
      res.set('X-RateLimit-Remaining', String(quota.remaining + 1));
      // What the provider says about an error is for the log; the browser only learns that it failed
      console.error('Remix failed:', e instanceof Error ? e.message : e);
      res.status(500).json({ error: 'Remix failed' });
    }
  }),
);

// Puts back the text from before the remixes (kept in original_content)
app.post(
  '/api/notes/:id/restore-original',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = req.userId;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const current = await getNote(id, userId);
    if (!current) return res.status(404).json({ error: 'Not found' });
    const restored = await restoreOriginal(id, userId);
    if (!restored) return res.status(409).json({ error: 'No original to restore' });
    res.json(restored);
  }),
);

// Must come last: turns errors from async routes into a JSON 500 instead of an unhandled rejection
app.use(errorHandler);
