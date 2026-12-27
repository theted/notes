import { queryClient } from '../queryClient';
import {
  ApiError,
  ConflictError,
  createNote,
  deleteNote,
  fetchNote,
  isUnauthorized,
  updateNote,
  type Note,
} from '../api';
import { createAutosave, type Autosave, type Text } from './autosave';
import { clearDraft, draftIds, readDraft, writeDraft, type DraftId } from './drafts';
import { titleFor } from './editing';

// The notes being written, by id. A session outlives its page: walking away from a note while a
// save is still under way, or failing, must not drop the text.
export type Session = Autosave & {
  // Set by the page showing this note; told when the note gets an id of its own
  onCreated?: (note: Note) => void;
};
const live = new Map<DraftId, Session>();

const store = (note: Note) => {
  queryClient.setQueryData(['note', note.id], note);
  void queryClient.invalidateQueries({ queryKey: ['notes'] });
};

// Text for this note that the server doesn't have
export const hasOwnText = (id: DraftId): boolean => {
  const session = live.get(id);
  return session ? !session.isClean() : !!readDraft(id);
};

// Opens a note for writing, or a new one if there's none yet
export const openSession = (note: Note | null): Session => {
  const startId: DraftId = note?.id ?? 'new';
  const running = live.get(startId);
  if (running) return running;

  let id = startId;
  const create = async (text: Text): Promise<Note> => {
    const created = await createNote(titleFor(text.title, text.content), text.content);
    clearDraft(id);
    live.delete(id);
    id = created.id;
    live.set(id, session);
    store(created);
    session.onCreated?.(created);
    return created;
  };

  const draft = readDraft(startId);
  const session: Session = createAutosave({
    start: { title: note?.title ?? '', content: note?.content ?? '' },
    base: draft?.base ?? note?.updatedAt ?? null,
    save: async (text, base) => {
      try {
        if (id === 'new' || base === null) return { kind: 'saved', note: await create(text) };
        const saved = await updateNote(id, titleFor(text.title, text.content), text.content, base);
        // What was typed or ticked during the save stays on the page
        const now = session.text();
        const same = now.title === text.title && now.content === text.content;
        store(
          same
            ? saved
            : { ...saved, title: titleFor(now.title, now.content), content: now.content },
        );
        return { kind: 'saved', note: saved };
      } catch (e) {
        if (e instanceof ConflictError) return { kind: 'conflict', theirs: e.current };
        // Deleted somewhere else while being written here: the text wins, as a new note
        if (e instanceof ApiError && e.status === 404) {
          return { kind: 'saved', note: await create(text) };
        }
        if (isUnauthorized(e)) {
          return { kind: 'refused', message: 'You are signed out. Copy your text first.' };
        }
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
          return { kind: 'refused', message: e.reason ?? "The server didn't accept this text." };
        }
        return { kind: 'failed' };
      }
    },
    onDraft: (text) => (text ? writeDraft(id, text) : clearDraft(id)),
  });
  live.set(id, session);
  if (draft) session.edit({ title: draft.title, content: draft.content });
  return session;
};

// Leaves a note: saves what's left, and keeps the session only as long as something isn't saved
export const leaveSession = async (session: Session): Promise<void> => {
  session.onCreated = undefined;
  await session.flush();
  if (!session.isClean() && !session.isBlank()) return;
  // Unless a page picked it up again meanwhile
  if (session.onCreated) return;
  for (const [id, other] of live) if (other === session) live.delete(id);
};

// True if something typed here isn't on the server
export const hasUnsaved = (): boolean =>
  Array.from(live.values()).some((s) => !s.isClean() && !s.isBlank());

export const flushAll = (): Promise<unknown> =>
  Promise.all(Array.from(live.values(), (s) => s.flush()));

// Forgets a note that is being deleted, so a late save can't bring it back
export const removeNote = async (id: number): Promise<void> => {
  await live.get(id)?.flush();
  await deleteNote(id);
  live.delete(id);
  clearDraft(id);
};

export const forgetSessions = (): void => {
  live.forEach((session) => session.stop());
  live.clear();
};

const notFoundAsNull = (e: unknown): null => {
  if (e instanceof ApiError && e.status === 404) return null;
  throw e;
};

// Newer drafts may belong to another tab that is still writing them
export const DRAFT_SETTLED_MS = 30_000;

// Saves text left on this device by a tab that closed too early, and says which notes that was.
// If the note has changed since, the draft stays: opening the note shows both versions.
export const recoverDrafts = async (): Promise<{ saved: string[]; differing: string[] }> => {
  const saved: string[] = [];
  const differing: string[] = [];
  for (const id of draftIds()) {
    if (live.has(id)) continue;
    const draft = readDraft(id);
    if (draft && Date.now() - draft.at < DRAFT_SETTLED_MS) continue;
    if (!draft || (!draft.title.trim() && !draft.content.trim())) {
      clearDraft(id);
      continue;
    }
    const title = titleFor(draft.title, draft.content);
    try {
      const note = id === 'new' ? null : await fetchNote(id).catch(notFoundAsNull);
      if (!note) store(await createNote(title, draft.content));
      else store(await updateNote(note.id, title, draft.content, draft.base ?? undefined));
      clearDraft(id);
      saved.push(title);
    } catch (e) {
      if (e instanceof ConflictError) differing.push(title);
      else if (isUnauthorized(e)) break;
    }
  }
  return { saved, differing };
};
