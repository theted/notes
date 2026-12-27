import type { Note } from './types.js';
import { fold, plainText } from './text.js';

// How the note matched: `terms` are the words to mark, as they appear in the note, and `snippet`
// is the stretch of its text around the first one
export type SearchHit = { note: Note; snippet: string; terms: string[] };

const SNIPPET_BEFORE = 36;
const SNIPPET_LENGTH = 180;
// Exact matches fewer than this bring in near misses (typos, skipped letters)
const ENOUGH = 3;
// Words of a note compared with a misspelt query; plenty for a note, and bounded for a novel
const MAX_WORDS = 20_000;
// Searching blocks the server, so near misses get this long and then settle for what they found
const NEAR_BUDGET_MS = 250;

const wordsOf = (folded: string): string[] =>
  Array.from(new Set(folded.match(/[\p{L}\p{N}]+/gu) ?? [])).slice(0, MAX_WORDS);

// Where a term sits in a text matters: whole words beat word starts, which beat the middle of one
const placeScore = (text: string, term: string): number => {
  let best = 0;
  for (
    let at = text.indexOf(term), n = 0;
    at >= 0 && n < 50;
    at = text.indexOf(term, at + 1), n++
  ) {
    const startsWord = at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]);
    const next = text[at + term.length];
    const endsWord = next === undefined || !/[\p{L}\p{N}]/u.test(next);
    best = Math.max(best, startsWord && endsWord ? 3 : startsWord ? 2 : 1);
    if (best === 3) break;
  }
  return best;
};

// Edits (insert, delete, replace, swap neighbours) from a to b, giving up above max
const editsBetween = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length];
};

// "mnstra" for "monstera": the word's letters in order, starting with its first, most of them there
const skipsLetters = (term: string, word: string): boolean => {
  if (term.length < 3 || word.length > term.length * 2 || word[0] !== term[0]) return false;
  let at = 0;
  for (const char of word) if (char === term[at]) at++;
  return at === term.length;
};

// 0 is no match, higher is closer
const nearness = (term: string, word: string): number => {
  if (term.length < 3) return 0;
  const allowed = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0;
  // Also against the start of longer words, so a typo still matches while you're typing
  const starts = word.length > term.length ? word.slice(0, term.length) : word;
  const edits = Math.min(editsBetween(term, word, allowed), editsBetween(term, starts, allowed));
  if (edits <= allowed) return 3 - edits;
  return skipsLetters(term, word) ? 1 : 0;
};

// Notes share most of their words, so each one is compared with a term only once
const createNearest = () => {
  const cache = new Map<string, Map<string, number>>();
  return (term: string, words: string[]): { word: string; score: number } => {
    let known = cache.get(term);
    if (!known) cache.set(term, (known = new Map()));
    let best = { word: '', score: 0 };
    for (const word of words) {
      // A typo in the very first letter is rare, and skipping those words makes this quick
      if (word[0] !== term[0] && word[1] !== term[0]) continue;
      let score = known.get(word);
      if (score === undefined) known.set(word, (score = nearness(term, word)));
      if (score > best.score) best = { word, score };
    }
    return best;
  };
};

const snippetAround = (text: string, terms: string[]): string => {
  const folded = fold(text);
  const at = Math.min(...terms.map((t) => folded.indexOf(t)).filter((i) => i >= 0));
  if (!Number.isFinite(at) || at <= SNIPPET_BEFORE) return text.slice(0, SNIPPET_LENGTH);
  // Start at a word, a little before the match
  const space = text.indexOf(' ', at - SNIPPET_BEFORE);
  const start = space >= 0 && space < at ? space + 1 : at;
  return `…${text.slice(start, start + SNIPPET_LENGTH)}`;
};

// Every word of the query has to match somewhere, in the title or the text. Titles count for more,
// and so does the query as one phrase. If that finds few notes, near misses follow.
export const rankNotes = (notes: Note[], query: string): SearchHit[] => {
  const phrase = fold(query).trim();
  const terms = Array.from(new Set(phrase.split(/\s+/).filter(Boolean)));
  if (!terms.length) return [];

  const entries = notes.map((note) => ({
    note,
    title: fold(note.title),
    content: fold(note.content),
  }));
  type Scored = { note: Note; score: number; terms: string[] };
  const byScore = (a: Scored, b: Scored) =>
    b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt);

  const exact: Scored[] = [];
  const rest: typeof entries = [];
  for (const entry of entries) {
    const scores = terms.map(
      (t) => placeScore(entry.title, t) * 20 + placeScore(entry.content, t) * 4,
    );
    if (scores.some((s) => s === 0)) {
      rest.push(entry);
      continue;
    }
    let score = scores.reduce((sum, s) => sum + s, 0) / terms.length;
    if (entry.title === phrase) score += 60;
    else if (entry.title.startsWith(phrase)) score += 30;
    else if (terms.length > 1 && entry.title.includes(phrase)) score += 20;
    if (terms.length > 1 && entry.content.includes(phrase)) score += 10;
    exact.push({ note: entry.note, score, terms });
  }
  exact.sort(byScore);

  const near: Scored[] = [];
  if (exact.length < ENOUGH) {
    const nearestWord = createNearest();
    const stopAt = performance.now() + NEAR_BUDGET_MS;
    for (const { note, title, content } of rest) {
      if (performance.now() > stopAt) break;
      const titleWords = wordsOf(title);
      const contentWords = wordsOf(content);
      const found: string[] = [];
      let score = 0;
      for (const term of terms) {
        if (title.includes(term) || content.includes(term)) {
          found.push(term);
          score += title.includes(term) ? 10 : 6;
          continue;
        }
        const inTitle = nearestWord(term, titleWords);
        const best = inTitle.score ? inTitle : nearestWord(term, contentWords);
        if (!best.score) continue;
        found.push(best.word);
        score += best.score * (inTitle.score ? 2 : 1);
      }
      if (found.length) near.push({ note, score: score / terms.length, terms: found });
    }
    near.sort(byScore);
  }

  return [...exact, ...near.slice(0, 10)].map(({ note, terms: marked }) => ({
    note,
    terms: marked,
    snippet: snippetAround(plainText(note.content), marked),
  }));
};
