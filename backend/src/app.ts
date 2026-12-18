import express from 'express';
import morgan from 'morgan';
import cors from 'cors';
import { z } from 'zod';
import { requirePassword } from './auth.js';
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
import { remixContent, listPersonas, probeOpenAICached } from './ai.js';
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
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Auth handshake: returns or creates user from password
app.get('/api/auth', requirePassword, (req, res) => {
  const userId = (req as any).userId as number;
  res.json({ ok: true, userId });
});

app.get(
  '/api/notes',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = (req as any).userId as number;
    const q = (req.query.q as string | undefined) || '';
    const notes = q.trim() ? await searchNotes(q.trim(), userId) : await listNotes(userId);
    // Send lightweight list payload with excerpt
    const toExcerpt = (md: string): string => {
      if (!md) return '';
      let src = md;
      // Strip raw HTML blocks for safety
      src = src.replace(/<[^>]+>/g, '');
      // Convert images to alt text
      src = src.replace(/!\[([^\]]*)\]\([^\)]*\)/g, '$1');
      // Links: keep text
      src = src.replace(/\[([^\]]+)\]\([^\)]*\)/g, '$1');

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
    const items = notes.map((n) => ({
      id: n.id,
      title: n.title,
      excerpt: toExcerpt(n.content),
      updatedAt: n.updatedAt,
    }));
    res.json(items);
  }),
);

app.get(
  '/api/notes/:id',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = (req as any).userId as number;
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
    return res.status(500).json(result);
  }),
);

const NoteSchema = z.object({ title: z.string().min(1), content: z.string().default('') });

app.post(
  '/api/notes',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = (req as any).userId as number;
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
    const userId = (req as any).userId as number;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const parse = NoteSchema.safeParse(req.body);
    if (!parse.success)
      return res.status(400).json({ error: 'Invalid payload', details: parse.error.flatten() });
    const note = await updateNote(id, parse.data, userId);
    if (!note) return res.status(404).json({ error: 'Not found' });
    res.json(note);
  }),
);

app.delete(
  '/api/notes/:id',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = (req as any).userId as number;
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
    const userId = (req as any).userId as number;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid id' });
    const Schema = z.object({ persona: z.string().min(1) });
    const parse = Schema.safeParse(req.body);
    if (!parse.success)
      return res.status(400).json({ error: 'Invalid payload', details: parse.error.flatten() });
    const current = await getNote(id, userId);
    if (!current) return res.status(404).json({ error: 'Not found' });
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
      const updated = await remixNoteContent(id, remixed, userId);
      if (!updated) throw new Error('Failed to update');
      res.json(updated);
    } catch (e) {
      await refundRemix(subjects, quota.day).catch((err) =>
        console.error('Remix refund failed:', err),
      );
      res.set('X-RateLimit-Remaining', String(quota.remaining + 1));
      const message = e instanceof Error ? e.message : String(e);
      res.status(500).json({ error: 'Remix failed', details: message });
    }
  }),
);

// Puts back the text from before the remixes (kept in original_content)
app.post(
  '/api/notes/:id/restore-original',
  requirePassword,
  asyncHandler(async (req, res) => {
    const userId = (req as any).userId as number;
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
