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
import { createAutosave, sameText, type Autosave, type Text } from './autosave';
import {
  claimDraft,
  clearDraft,
  draftsLeftBehind,
  fingerprint,
  listDrafts,
  removeDraft,
  writeDraft,
  type DraftId,
  type StoredDraft,
} from './drafts';
import { titleFor } from './editing';
import { askOtherTabsToSave, countOtherTabs, randomId, TAB } from './tabs';

// The notes being written, by id. A session outlives its page: walking away from a note while a
// save is still under way, or failing, must not drop the text.
export type Session = Autosave & {
  // Set by the page showing this note; told when the note gets an id of its own
  onCreated?: (note: Note) => void;
};
const live = new Map<DraftId, Session>();

// Tries to remember while no answer comes. Forgetting one costs no more than a needless question.
const MAX_SENT = 20;

const store = (note: Note) => {
  queryClient.setQueryData(['note', note.id], note);
  void queryClient.invalidateQueries({ queryKey: ['notes'] });
};

// As it is saved: a note without a title is called after its first line
const named = ({ title, content }: Text): Text => ({ title: titleFor(title, content), content });

// Saves over the version a text started from. If the note holds something else by now, that can be an
// earlier text of ours whose answer never came (`sent`), and then it isn't a conflict.
const saveOver = async (
  id: number,
  { title, content }: Text,
  base: string,
  sent: readonly string[],
): Promise<Note> => {
  try {
    return await updateNote(id, title, content, base);
  } catch (e) {
    if (!(e instanceof ConflictError) || !sent.includes(fingerprint(e.current))) throw e;
    return updateNote(id, title, content, e.current.updatedAt);
  }
};

// Makes a note of a text. If an earlier try got through after all, `key` finds the note that made,
// and it gets the text as it is now.
const saveNew = async (text: Text, key: string, sent: readonly string[]): Promise<Note> => {
  const note = await createNote(text.title, text.content, key);
  return sameText(note, text) ? note : saveOver(note.id, text, note.createdAt, sent);
};

// Text for this note that the server doesn't have
export const hasOwnText = (id: DraftId): boolean => {
  const session = live.get(id);
  return session ? !session.isClean() : draftsLeftBehind(id).length > 0;
};

// Opens a note for writing, or a new one if there's none yet
export const openSession = (note: Note | null): Session => {
  const startId: DraftId = note?.id ?? 'new';
  const running = live.get(startId);
  if (running) return running;

  const start = { title: note?.title ?? '', content: note?.content ?? '' };
  const left = claimDraft(startId);
  let id = startId;
  const key = left?.key ?? randomId();
  // The tab that left it may have been sending it
  let sent = left ? [...left.sent, fingerprint(named(left))] : [];

  // From here on this is about another note than before: usually a new one that now has an id
  const moveTo = (next: Note) => {
    clearDraft(id);
    live.delete(id);
    id = next.id;
    live.set(id, session);
    store(next);
    session.onCreated?.(next);
  };

  const session: Session = createAutosave({
    start,
    base: left ? (left.base ?? note?.createdAt ?? null) : (note?.updatedAt ?? null),
    save: async (written, base) => {
      const text = named(written);
      const mark = fingerprint(text);
      sent = [...sent.filter((other) => other !== mark), mark].slice(-MAX_SENT);
      // Noted before it leaves, in case this tab doesn't live to hear the answer
      writeDraft(id, { ...session.text(), base, key, sent });
      try {
        let saved: Note;
        if (id === 'new' || base === null) moveTo((saved = await saveNew(text, key, sent)));
        else {
          saved = await saveOver(id, text, base, sent);
          // What was typed or ticked during the save stays on the page
          const now = session.text();
          store(sameText(now, written) ? saved : { ...saved, ...named(now) });
        }
        sent = [];
        return { kind: 'saved', note: saved };
      } catch (e) {
        if (e instanceof ConflictError) {
          if (id !== e.current.id) {
            moveTo(e.current);
            writeDraft(id, { ...session.text(), base: e.current.createdAt, key, sent });
          }
          return { kind: 'conflict', theirs: e.current };
        }
        // Deleted somewhere else while being written here: the text wins, as a new note
        if (e instanceof ApiError && e.status === 404) {
          const created = await saveNew(text, key, sent);
          moveTo(created);
          sent = [];
          return { kind: 'saved', note: created };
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
    onDraft: (draft) => {
      if (draft) return writeDraft(id, { ...draft, key, sent });
      sent = [];
      clearDraft(id);
      return true;
    },
  });
  live.set(id, session);
  if (left && sameText(left, start)) clearDraft(id);
  else if (left) session.edit({ title: left.title, content: left.content });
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

const isBlank = (text: Text): boolean => !text.title.trim() && !text.content.trim();

// True if something typed in this tab isn't on the server
export const hasUnsavedHere = (): boolean =>
  Array.from(live.values()).some((s) => !s.isClean() && !s.isBlank());

// The same for all tabs, including those that were closed
export const hasUnsaved = (): boolean =>
  hasUnsavedHere() || listDrafts().some(({ tab, draft }) => tab !== TAB && !isBlank(draft));

export const flushAll = (): Promise<unknown> =>
  Promise.all(Array.from(live.values(), (s) => s.flush()));

// Forgets a note that is being deleted, so a late save can't bring it back
export const removeNote = async (id: number): Promise<void> => {
  const session = live.get(id);
  await session?.flush();
  await deleteNote(id);
  session?.stop();
  live.delete(id);
  clearDraft(id);
  draftsLeftBehind(id).forEach(({ name }) => removeDraft(name));
};

export const forgetSessions = (): void => {
  live.forEach((session, id) => {
    session.stop();
    clearDraft(id);
  });
  live.clear();
};

const notFoundAsNull = (e: unknown): null => {
  if (e instanceof ApiError && e.status === 404) return null;
  throw e;
};

type Recovered = { saved: string[]; differing: { id: number; title: string }[] };

// Drafts found to differ from their note. They wait for the note to be opened, without being tried
// and announced again on every visit to this tab.
const differs = new Set<string>();

const recover = async ({ name, id, draft }: StoredDraft, result: Recovered): Promise<void> => {
  const text = named(draft);
  try {
    const note = id === 'new' ? null : await fetchNote(id).catch(notFoundAsNull);
    store(
      note
        ? await saveOver(note.id, text, draft.base ?? note.createdAt, draft.sent)
        : await saveNew(text, draft.key, draft.sent),
    );
    removeDraft(name);
    result.saved.push(text.title);
  } catch (e) {
    if (!(e instanceof ConflictError)) return;
    differs.add(name);
    result.differing.push({ id: e.current.id, title: text.title });
  }
};

const recoverAll = async (): Promise<Recovered> => {
  const result: Recovered = { saved: [], differing: [] };
  await countOtherTabs();
  for (const stored of draftsLeftBehind()) {
    if (isBlank(stored.draft)) removeDraft(stored.name);
    // A note being written here has text of its own to save first
    else if ((stored.id === 'new' || !live.has(stored.id)) && !differs.has(stored.name)) {
      await recover(stored, result);
    }
  }
  return result;
};

// Saves text left on this device by tabs that closed too early, and says which notes that was. If the
// note has changed since, the draft stays: opening the note shows both versions. One run at a time.
let lastRun: Promise<unknown> = Promise.resolve();
export const recoverDrafts = (): Promise<Recovered> => {
  const run = lastRun.then(recoverAll);
  lastRun = run.catch(() => {});
  return run;
};

// Before signing out: gets what was typed, in this tab, another one or a closed one, to the server.
// True if some of it couldn't be saved.
export const saveEverywhere = async (): Promise<boolean> => {
  const [others] = await Promise.all([askOtherTabsToSave(), flushAll(), recoverDrafts()]);
  return others || hasUnsaved();
};
