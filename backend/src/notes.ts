import { literal } from 'sequelize';
import type { Note, NoteInput } from './types.js';
import { NoteModel } from './orm.js';
import { HttpError } from './asyncHandler.js';
import { toIso } from './time.js';

export const TITLE_MAX_CHARS = 500;
// The most a notebook can hold. Far more than a person types: 20 MB is some 3,000 pages of plain text.
export const NOTEBOOK_MAX_CHARS = 20_000_000;
export const NOTEBOOK_MAX_NOTES = 5_000;

// Throws if a notebook has no room for this much more text
const assertRoom = async (userId: number, added: number, addedNotes = 0) => {
  if (added <= 0 && !addedNotes) return;
  const where = { user_id: userId };
  const [chars, count] = await Promise.all([
    NoteModel.findOne({
      attributes: [
        [literal("SUM(LENGTH(content) + LENGTH(COALESCE(original_content, '')))"), 'chars'],
      ],
      where,
      raw: true,
    }) as unknown as Promise<{ chars: number | null } | null>,
    NoteModel.count({ where }),
  ]);
  if ((chars?.chars ?? 0) + added > NOTEBOOK_MAX_CHARS || count + addedNotes > NOTEBOOK_MAX_NOTES) {
    throw new HttpError(
      413,
      'Notebook full',
      'This notebook is full. Delete or shorten some notes to make room.',
    );
  }
};

const assertTitle = (title: string) => {
  if (title.length > TITLE_MAX_CHARS) {
    throw new HttpError(
      400,
      'Title too long',
      `Titles can be up to ${TITLE_MAX_CHARS} characters.`,
    );
  }
};

const rowToNote = (row: NoteModel): Note => ({
  id: row.id,
  title: row.title,
  content: row.content,
  originalContent: row.original_content ?? null,
  createdAt: toIso(row.created_at),
  updatedAt: toIso(row.updated_at),
});

export const getNote = async (id: number, userId: number): Promise<Note | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  return row ? rowToNote(row) : null;
};

// Sorted here and not in SQL, where the two stored time formats don't compare
const newestFirst = (a: Note, b: Note): number =>
  b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id;

export const listNotes = async (userId: number): Promise<Note[]> => {
  const rows = await NoteModel.findAll({ where: { user_id: userId } });
  return rows.map(rowToNote).sort(newestFirst);
};

export const createNote = async (input: NoteInput, userId: number): Promise<Note> => {
  assertTitle(input.title);
  await assertRoom(userId, input.content.length, 1);
  const row = await NoteModel.create({
    title: input.title,
    content: input.content,
    user_id: userId,
  });
  return rowToNote(row);
};

export const updateNote = async (
  id: number,
  input: NoteInput,
  userId: number,
): Promise<Note | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  if (!row) return null;
  // Titles saved before there was a limit may stay as they are
  if (input.title !== row.title) assertTitle(input.title);
  await assertRoom(userId, input.content.length - row.content.length);
  row.title = input.title;
  row.content = input.content;
  await row.save();
  return rowToNote(row);
};

// Stores a remix result, keeping the text from before the first remix (later remixes keep it)
export const remixNoteContent = async (
  id: number,
  remixed: string,
  userId: number,
): Promise<Note | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  if (!row) return null;
  row.original_content = row.original_content ?? row.content;
  row.content = remixed;
  await row.save();
  return rowToNote(row);
};

// Swaps content and original_content in one save, so restoring never destroys anything (hand
// edits made after a remix end up in original_content) and doing it again swaps back.
// Null if there's nothing to restore
export const restoreOriginal = async (id: number, userId: number): Promise<Note | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  if (!row || row.original_content == null) return null;
  const previous = row.content;
  row.content = row.original_content;
  row.original_content = previous;
  await row.save();
  return rowToNote(row);
};

export const deleteNote = async (id: number, userId: number): Promise<boolean> => {
  const result = await NoteModel.destroy({ where: { id, user_id: userId } });
  return result > 0;
};

// Simple fuzzy subsequence matcher with basic scoring (case-insensitive)
const fuzzyScore = (query: string, text: string): number => {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 0;

  // Exact/substring bonuses
  let score = 0;
  const idx = t.indexOf(q);
  if (idx >= 0) {
    score += 100 - Math.min(idx, 90);
  }

  // Subsequence pass
  let ti = 0;
  let run = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    const found = t.indexOf(ch, ti);
    if (found === -1) return -Infinity; // not a subsequence
    run = found === ti ? run + 2 : 0;
    score += 5 + Math.max(0, 3 - (found - ti));
    ti = found + 1;
  }
  score += run; // contiguous bonus
  return score;
};

// Loose fallback scorer: token-based substring hits (case-insensitive)
const looseScore = (query: string, title: string, content: string): number => {
  const q = query.toLowerCase().trim();
  if (!q) return 0;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;
  const tTitle = title.toLowerCase();
  const tContent = content.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (tTitle.includes(tok)) score += 20; // strong weight to title hits
    if (tContent.includes(tok)) score += 8;
  }
  // small bonus if full query appears in title/content
  if (tTitle.includes(q)) score += 25;
  if (tContent.includes(q)) score += 10;
  return score;
};

export const searchNotes = async (query: string, userId: number): Promise<Note[]> => {
  const rows = await NoteModel.findAll({ where: { user_id: userId } });
  type Scored = { row: NoteModel; score: number };

  // Primary pass: subsequence match on title and content
  const primary: Scored[] = rows
    .map((r: NoteModel) => {
      const titleScore = fuzzyScore(query, r.title);
      const contentScore = fuzzyScore(query, r.content) * 0.5; // weight content lower
      return { row: r, score: titleScore + contentScore };
    })
    .filter((s: Scored) => s.score > -Infinity)
    .sort((a: Scored, b: Scored) => b.score - a.score);

  // If enough matches or empty query, return primary
  if (primary.length >= 3 || query.trim().length === 0) {
    return primary.map((s) => rowToNote(s.row));
  }

  // Fallback pass: looser token-based substring scoring to surface near matches
  const inPrimary = new Set(primary.map((s) => s.row.id));
  const fallback: Scored[] = rows
    .filter((r: NoteModel) => !inPrimary.has(r.id))
    .map((r: NoteModel) => ({ row: r, score: looseScore(query, r.title, r.content) }))
    .filter((s: Scored) => s.score > 0)
    .sort((a: Scored, b: Scored) => b.score - a.score)
    .slice(0, 10);

  const combined = [...primary, ...fallback];
  return combined.map((s) => rowToNote(s.row));
};
