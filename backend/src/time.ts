export const nowIso = (): string => new Date().toISOString();

// Older rows hold SQLite's own format, "2026-12-27 10:12:23": UTC, but without saying so, which
// makes browsers read it as local time and sorts it before every ISO time of the same day.
const SQLITE_TIME = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/;

export const toIso = (stored: string): string => {
  const match = SQLITE_TIME.exec(stored);
  return match ? `${match[1]}T${match[2]}.000Z` : stored;
};
