import { literal, UniqueConstraintError } from 'sequelize';
import type { Note, NoteInput } from './types.js';
import { NoteModel } from './orm.js';
import { HttpError } from './errors.js';
import { rankNotes, type SearchHit } from './search.js';
import { nowIso, toIso } from './time.js';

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
    throw new HttpError(413, 'Notebook full', {
      message: 'This notebook is full. Delete or shorten some notes to make room.',
    });
  }
};

const assertTitle = (title: string) => {
  if (title.length > TITLE_MAX_CHARS) {
    throw new HttpError(400, 'Title too long', {
      message: `Titles can be up to ${TITLE_MAX_CHARS} characters.`,
    });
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

const findByKey = async (key: string, userId: number): Promise<Note | null> => {
  const row = await NoteModel.findOne({ where: { user_id: userId, create_key: key } });
  return row ? rowToNote(row) : null;
};

// With a `key`, asking again makes no second note: the answer is the first one, as it is by now
export const createNote = async (
  input: NoteInput,
  userId: number,
  key?: string,
): Promise<{ note: Note; created: boolean }> => {
  const existing = key === undefined ? null : await findByKey(key, userId);
  if (existing) return { note: existing, created: false };
  assertTitle(input.title);
  await assertRoom(userId, input.content.length, 1);
  const time = nowIso();
  try {
    const row = await NoteModel.create({
      title: input.title,
      content: input.content,
      user_id: userId,
      create_key: key ?? null,
      created_at: time,
      updated_at: time,
    });
    return { note: rowToNote(row), created: true };
  } catch (e) {
    // The same request arrived twice at once, and the other one was first
    const first =
      e instanceof UniqueConstraintError && key !== undefined && (await findByKey(key, userId));
    if (!first) throw e;
    return { note: first, created: false };
  }
};

// The note changed since the text being saved was read; `current` is what it holds now
export type Conflict = { conflict: true; current: Note };

// Writes only if the row still is what was read, so nothing saved in between gets lost
const writeIfUnchanged = async (
  row: NoteModel,
  values: Partial<Pick<NoteModel, 'title' | 'content' | 'original_content'>>,
): Promise<Note | Conflict | null> => {
  const where = { id: row.id, user_id: row.user_id, updated_at: row.updated_at };
  const [written] = await NoteModel.update({ ...values, updated_at: nowIso() }, { where });
  const current = await getNote(row.id, row.user_id);
  if (!current) return null;
  return written ? current : { conflict: true, current };
};

// `base` is the updatedAt of the version the edit started from. Without it, the last save wins.
export const updateNote = async (
  id: number,
  input: NoteInput,
  userId: number,
  base?: string,
): Promise<Note | Conflict | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  if (!row) return null;
  // Nothing to write: don't move the note to the top of the list for it
  if (input.title === row.title && input.content === row.content) return rowToNote(row);
  if (base !== undefined && base !== toIso(row.updated_at)) {
    return { conflict: true, current: rowToNote(row) };
  }
  // Titles saved before there was a limit may stay as they are
  if (input.title !== row.title) assertTitle(input.title);
  await assertRoom(userId, input.content.length - row.content.length);
  const saved = await writeIfUnchanged(row, { title: input.title, content: input.content });
  // Someone else saved during this very request; without a base, the last one still wins
  if (saved && 'conflict' in saved && base === undefined) {
    return updateNote(id, input, userId);
  }
  return saved;
};

// Stores a remix result, keeping the text from before the first remix (later remixes keep it).
// `remixedFrom` is the text the AI was given: if the note says something else by now, the remix
// would overwrite an edit, so it isn't stored.
export const remixNoteContent = async (
  id: number,
  remixed: string,
  userId: number,
  remixedFrom?: string,
): Promise<Note | Conflict | null> => {
  const row = await NoteModel.findOne({ where: { id, user_id: userId } });
  if (!row) return null;
  if (remixedFrom !== undefined && row.content !== remixedFrom) {
    return { conflict: true, current: rowToNote(row) };
  }
  return writeIfUnchanged(row, {
    original_content: row.original_content ?? row.content,
    content: remixed,
  });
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

export const searchNotes = async (query: string, userId: number): Promise<SearchHit[]> => {
  const rows = await NoteModel.findAll({ where: { user_id: userId } });
  return rankNotes(rows.map(rowToNote), query);
};
