import type { Text } from './autosave';

// Text the server doesn't have yet, kept on this device so that a crash, a closed tab or a lost
// connection doesn't take it. Removed as soon as it is saved.
// `at`: when it was written, in ms
export type Draft = Text & { base: string | null; at: number };
export type DraftId = number | 'new';

const PREFIX = 'noteDraft:';

export const readDraft = (id: DraftId): Draft | null => {
  try {
    const draft = JSON.parse(localStorage.getItem(PREFIX + id) ?? 'null') as Partial<Draft> | null;
    if (typeof draft?.title !== 'string' || typeof draft.content !== 'string') return null;
    const { title, content, base = null, at = 0 } = draft;
    return { title, content, base, at };
  } catch {
    return null;
  }
};

export const writeDraft = (id: DraftId, draft: Omit<Draft, 'at'>): void => {
  try {
    localStorage.setItem(PREFIX + id, JSON.stringify({ ...draft, at: Date.now() }));
  } catch {
    // Storage full or switched off: autosave is still trying
  }
};

export const clearDraft = (id: DraftId): void => {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {
    // Nothing to clear without storage
  }
};

export const draftIds = (): DraftId[] => {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .map((key) => key.slice(PREFIX.length))
      .map((id) => (id === 'new' ? id : Number(id)))
      .filter((id) => id === 'new' || Number.isInteger(id));
  } catch {
    return [];
  }
};
