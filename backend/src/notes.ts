import { literal } from 'sequelize';
import type { Note, NoteInput } from './types.js';
import { NoteModel } from './orm.js';
import { HttpError } from './asyncHandler.js';
import { rankNotes, type SearchHit } from './search.js';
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

export const searchNotes = async (query: string, userId: number): Promise<SearchHit[]> => {
  const rows = await NoteModel.findAll({ where: { user_id: userId } });
  return rankNotes(rows.map(rowToNote), query);
};
