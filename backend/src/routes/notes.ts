import { Router } from 'express';
import { z } from 'zod';
import { requirePassword } from '../auth.js';
import { HttpError } from '../errors.js';
import { toExcerpt } from '../excerpt.js';
import { createNote, deleteNote, getNote, listNotes, searchNotes, updateNote } from '../notes.js';
import { plainText } from '../text.js';
import type { Note } from '../types.js';
import { body, found, noteId } from './input.js';

const MAX_QUERY_LENGTH = 200;
const PREVIEW_CHARS = 180;
const PREVIEW_SOURCE_CHARS = 2_000;

const NoteSchema = z.object({ title: z.string().min(1), content: z.string().default('') });
// createKey: any text that is unique to this new note. Sending the same one again answers 200 with
// the note it made the first time.
const NewNoteSchema = NoteSchema.extend({ createKey: z.string().min(1).max(100).optional() });
// baseUpdatedAt: the updatedAt of the version being edited. If the note has changed since, the
// answer is a 409 with the current note, and nothing is overwritten.
const NoteUpdateSchema = NoteSchema.extend({ baseUpdatedAt: z.string().optional() });

const preview = (note: Note): string =>
  plainText(note.content.slice(0, PREVIEW_SOURCE_CHARS)).slice(0, PREVIEW_CHARS);

export const notesRouter = Router();

// ?q= searches. ?brief=1 leaves out the long markdown excerpts, for a list that shows one line per
// note.
notesRouter.get('/notes', requirePassword, async (req, res) => {
  const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().slice(0, MAX_QUERY_LENGTH);
  const brief = req.query.brief === '1';
  // Search results also say what matched: the text around it, and the words to mark
  const hits: { note: Note; snippet?: string; terms?: string[] }[] = q
    ? await searchNotes(q, req.userId)
    : (await listNotes(req.userId)).map((note) => ({ note }));
  res.json(
    hits.map(({ note, ...match }) => ({
      id: note.id,
      title: note.title,
      ...(brief ? {} : { excerpt: toExcerpt(note.content) }),
      preview: preview(note),
      updatedAt: note.updatedAt,
      ...match,
    })),
  );
});

notesRouter.post('/notes', requirePassword, async (req, res) => {
  const { createKey, ...input } = body(req, NewNoteSchema);
  const { note, created } = await createNote(input, req.userId, createKey);
  res.status(created ? 201 : 200).json(note);
});

notesRouter.get('/notes/:id', requirePassword, async (req, res) => {
  res.json(found(await getNote(noteId(req), req.userId)));
});

notesRouter.put('/notes/:id', requirePassword, async (req, res) => {
  const id = noteId(req);
  const { baseUpdatedAt, ...input } = body(req, NoteUpdateSchema);
  const note = found(await updateNote(id, input, req.userId, baseUpdatedAt));
  if ('conflict' in note) {
    throw new HttpError(409, 'Note changed', {
      message: 'This note was changed somewhere else since you opened it.',
      note: note.current,
    });
  }
  res.json(note);
});

notesRouter.delete('/notes/:id', requirePassword, async (req, res) => {
  if (!(await deleteNote(noteId(req), req.userId))) throw new HttpError(404, 'Not found');
  res.status(204).end();
});
