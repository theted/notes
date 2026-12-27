// Finding the words a search matched, to put the highlighter on them. Folding is the same as the
// server's (backend/src/text.ts): lower case, no accents, and every position stays where it was.
export const fold = (text: string): string =>
  text
    .replace(/[\u0080-\uffff]/g, (char) => {
      const base = char.normalize('NFD')[0].toLowerCase();
      return base.length === 1 ? base : char;
    })
    .toLowerCase();

export type Span = { start: number; end: number };

const MAX_SPANS = 500;

// Every place a term occurs, in order, with overlaps merged
export const findSpans = (text: string, terms: readonly string[]): Span[] => {
  const folded = fold(text);
  const spans: Span[] = [];
  for (const term of terms) {
    if (!term) continue;
    let at = folded.indexOf(term);
    while (at >= 0 && spans.length < MAX_SPANS) {
      spans.push({ start: at, end: at + term.length });
      at = folded.indexOf(term, at + term.length);
    }
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
};

export type Piece = { text: string; marked: boolean };

export const splitMarks = (text: string, terms: readonly string[]): Piece[] => {
  const pieces: Piece[] = [];
  let at = 0;
  for (const { start, end } of findSpans(text, terms)) {
    if (start > at) pieces.push({ text: text.slice(at, start), marked: false });
    pieces.push({ text: text.slice(start, end), marked: true });
    at = end;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), marked: false });
  return pieces;
};
