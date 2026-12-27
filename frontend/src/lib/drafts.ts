import { isPasswordCurrent } from '../api';
import type { Text } from './autosave';
import { isTabOpen, noticeTab, TAB } from './tabs';

// Text the server doesn't have yet, kept on this device so that a crash, a closed tab or a lost
// connection doesn't take it. Removed as soon as it is saved. Each tab writes its own, so that one tab
// saving a note never removes what another has typed in it.
export type Draft = Text & {
  // The updatedAt of the version it started from; null for a new note
  base: string | null;
  // When it was written, in ms
  at: number;
  // Goes along when a new note is made of it, so that trying twice doesn't make two
  key: string;
  // Fingerprints of the texts sent since the last answer: any of them may have been saved
  sent: string[];
};
export type DraftId = number | 'new';
export type StoredDraft = { name: string; id: DraftId; tab: string; draft: Draft };

const nameOf = (id: DraftId, tab: string) => `noteDraft:${id}:${tab}`;
const parseName = (name: string): { id: DraftId; tab: string } | null => {
  const [, id, tab] = /^noteDraft:(new|\d+):(\w+)$/.exec(name) ?? [];
  return id ? { id: id === 'new' ? id : Number(id), tab } : null;
};

const read = (name: string): Draft | null => {
  try {
    const draft = JSON.parse(localStorage.getItem(name) ?? 'null') as Partial<Draft> | null;
    if (typeof draft?.title !== 'string' || typeof draft.content !== 'string') return null;
    const { title, content, base = null, at = 0, key = name, sent = [] } = draft;
    return { title, content, base, at, key, sent };
  } catch {
    return null;
  }
};

// Says whether the text is kept. Once another tab has signed out it isn't: the next person to sign in
// here would find it in their notebook.
export const writeDraft = (id: DraftId, draft: Omit<Draft, 'at'>, at = Date.now()): boolean => {
  if (!isPasswordCurrent()) return false;
  try {
    localStorage.setItem(nameOf(id, TAB), JSON.stringify({ ...draft, at }));
    return true;
  } catch {
    // Storage full or switched off
    return false;
  }
};

export const removeDraft = (name: string): void => {
  try {
    localStorage.removeItem(name);
  } catch {
    // Nothing to remove without storage
  }
};
export const clearDraft = (id: DraftId): void => removeDraft(nameOf(id, TAB));

// Every draft on this device, the oldest first
export const listDrafts = (): StoredDraft[] => {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
      .flatMap((name) => {
        const from = parseName(name);
        const draft = from && read(name);
        return draft ? [{ name, ...from, draft }] : [];
      })
      .sort((a, b) => a.draft.at - b.draft.at);
  } catch {
    return [];
  }
};

// For browsers that can't say which tabs are open: text this old is taken to be from a closed one
export const DRAFT_SETTLED_MS = 30_000;

// Drafts whose tab is gone
export const draftsLeftBehind = (id?: DraftId): StoredDraft[] =>
  listDrafts().filter(
    (stored) =>
      (id === undefined || stored.id === id) &&
      !(isTabOpen(stored.tab) ?? Date.now() - stored.draft.at < DRAFT_SETTLED_MS),
  );

// Takes over the newest text a closed tab left for this note. Any older ones stay where they are.
export const claimDraft = (id: DraftId): Draft | null => {
  const left = draftsLeftBehind(id).at(-1);
  if (!left) return null;
  removeDraft(left.name);
  writeDraft(id, left.draft, left.draft.at);
  return left.draft;
};

// A tab that writes a draft is open
export const watchDrafts = (): void =>
  window.addEventListener('storage', (e: StorageEvent) => {
    const from = e.newValue === null ? null : parseName(e.key ?? '');
    if (from) noticeTab(from.tab);
  });

// A short name for a text (cyrb53), to recognise it later without keeping a copy
export const fingerprint = ({ title, content }: Text): string => {
  const text = `${title}\n${content}`;
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
};
