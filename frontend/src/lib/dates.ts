import type { NoteListItem } from '../api';

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
// Rounded, because a day with a clock change isn't 24 hours long
const daysAgo = (d: Date, now: Date): number => Math.round((startOfDay(now) - startOfDay(d)) / DAY);

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const month = new Intl.DateTimeFormat('en', { month: 'long' });
const full = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// The heading a note is listed under
export const groupLabel = (iso: string, now = new Date()): string => {
  const d = new Date(iso);
  const days = daysAgo(d, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Earlier this week';
  if (d.getFullYear() === now.getFullYear()) {
    return d.getMonth() === now.getMonth() ? 'Earlier this month' : month.format(d);
  }
  return String(d.getFullYear());
};

// Only what the heading leaves open: a time today, a day this week, a date before that
export const rowTime = (iso: string, now = new Date()): string => {
  const d = new Date(iso);
  const days = daysAgo(d, now);
  if (days <= 1) return time.format(d);
  return days < 7 ? weekday.format(d) : dayMonth.format(d);
};

export const editedAt = (iso: string, now = new Date()): string => {
  const d = new Date(iso);
  const days = daysAgo(d, now);
  if (days <= 0) return `Edited at ${time.format(d)}`;
  if (days === 1) return 'Edited yesterday';
  return `Edited ${(d.getFullYear() === now.getFullYear() ? dayMonth : full).format(d)}`;
};

export type NoteGroup = { label: string; notes: NoteListItem[] };

export const groupByDate = (notes: NoteListItem[], now = new Date()): NoteGroup[] => {
  const groups: NoteGroup[] = [];
  for (const note of notes) {
    const label = groupLabel(note.updatedAt, now);
    const last = groups.at(-1);
    if (last?.label === label) last.notes.push(note);
    else groups.push({ label, notes: [note] });
  }
  return groups;
};
