// Where the caret was in each note, so that editing goes on from there
const startKey = (id: number) => `noteCursorStart:${id}`;
const endKey = (id: number) => `noteCursorEnd:${id}`;

export const savedCaret = (id: number, length: number): { at: number; end: number } | null => {
  try {
    const at = localStorage.getItem(startKey(id));
    const end = localStorage.getItem(endKey(id));
    if (at === null || end === null) return null;
    return { at: Math.min(length, Number(at) || 0), end: Math.min(length, Number(end) || 0) };
  } catch {
    return null;
  }
};

export const saveCaret = (id: number, start: number, end: number): void => {
  try {
    localStorage.setItem(startKey(id), String(start));
    localStorage.setItem(endKey(id), String(end));
  } catch {
    // Starts somewhere else next time
  }
};
