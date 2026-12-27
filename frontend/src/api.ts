const BASE = (import.meta.env?.VITE_API_BASE as string | undefined) ?? '/api';

const readPassword = (): string | null => {
  try {
    return localStorage.getItem('password');
  } catch {
    return null;
  }
};

// The notebook this tab has open. Kept here and not read from the storage every time: if another
// tab opens a different notebook, a late save from this one still goes to its own.
let password = readPassword();

export const hasPassword = (): boolean => !!password;
export const setPassword = (next: string | null): void => {
  password = next;
};
export const isPasswordCurrent = (): boolean => (readPassword() ?? '') === (password ?? '');

const withPassword = (headers?: HeadersInit): HeadersInit => ({
  ...(headers ?? {}),
  'X-Password': password ?? '',
});

// Thrown for a non-2xx answer; `status` lets callers tell a real 401 from a hiccup. Network
// failures stay plain TypeErrors from fetch.
export class ApiError extends Error {
  status: number;
  // The server's own explanation, when it has one that's meant to be read
  reason: string | undefined;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export const isUnauthorized = (e: unknown): boolean => e instanceof ApiError && e.status === 401;

// Something to show for a failed request, whatever went wrong
export const reasonFor = (e: unknown): string =>
  e instanceof ApiError
    ? (e.reason ?? 'The server had a problem. Try again in a moment.')
    : "Can't reach the server. Check your connection and try again.";

// Thrown when the note was changed somewhere else since the version being saved was read
export class ConflictError extends ApiError {
  current: Note;
  constructor(current: Note) {
    super('Note changed', 409);
    this.current = current;
  }
}

const assertOk = async (res: Response, message: string): Promise<void> => {
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { message?: string; note?: Note };
  if (res.status === 409 && body.note) throw new ConflictError(body.note);
  throw new ApiError(message, res.status, body.message);
};

export type Session = { userId: number; isNew: boolean };

export const signIn = async (attempt: string): Promise<Session> => {
  const res = await fetch(`${BASE}/auth`, { headers: { 'X-Password': attempt } });
  await assertOk(res, 'Sign-in failed');
  const { userId, isNew = false } = (await res.json()) as { userId: number; isNew?: boolean };
  return { userId, isNew };
};

export type NoteListItem = {
  id: number;
  title: string;
  // The start of the text, without its markdown
  preview: string;
  updatedAt: string;
  // Search results only: the text around the match, and the words to mark
  snippet?: string;
  terms?: string[];
};

export type Note = {
  id: number;
  title: string;
  content: string;
  // Text from before the first remix (kept server-side), null if never remixed
  originalContent: string | null;
  createdAt: string;
  updatedAt: string;
};

export const fetchNotes = async (q: string, signal?: AbortSignal): Promise<NoteListItem[]> => {
  const url = new URL(BASE + '/notes', window.location.origin);
  url.searchParams.set('brief', '1');
  if (q) url.searchParams.set('q', q);
  const res = await fetch(url.toString(), { headers: withPassword(), signal });
  await assertOk(res, 'Failed to fetch notes');
  return res.json();
};

export const fetchNote = async (id: number): Promise<Note> => {
  const res = await fetch(`${BASE}/notes/${id}`, { headers: withPassword() });
  await assertOk(res, 'Not found');
  return res.json();
};

// Browsers cap what may still be sent while a page closes at 64 KB
const KEEPALIVE_MAX = 60_000;
const sending = (method: 'POST' | 'PUT', value: object): RequestInit => {
  const body = JSON.stringify(value);
  return {
    method,
    headers: withPassword({ 'Content-Type': 'application/json' }),
    body,
    keepalive: new Blob([body]).size < KEEPALIVE_MAX,
  };
};

// `createKey` is made up for this new note. Sending the same one again makes no second note: the
// answer is the one from the first time, as it is by now.
export const createNote = async (
  title: string,
  content: string,
  createKey: string,
): Promise<Note> => {
  const res = await fetch(`${BASE}/notes`, sending('POST', { title, content, createKey }));
  await assertOk(res, 'Create failed');
  return res.json();
};

// `base` is the updatedAt of the version the edit started from. If the note is newer than that by
// now, this throws a ConflictError and nothing is overwritten.
export const updateNote = async (
  id: number,
  title: string,
  content: string,
  base: string,
): Promise<Note> => {
  const res = await fetch(
    `${BASE}/notes/${id}`,
    sending('PUT', { title, content, baseUpdatedAt: base }),
  );
  await assertOk(res, 'Update failed');
  return res.json();
};

export const deleteNote = async (id: number): Promise<void> => {
  const res = await fetch(`${BASE}/notes/${id}`, { method: 'DELETE', headers: withPassword() });
  await assertOk(res, 'Delete failed');
};

// Thrown when today's remixes are used up; the message says when they come back
export class RemixLimitError extends Error {}

// `remaining`: remixes left today for this notebook and connection, whichever is lower
export type RemixResult = { note: Note; remaining: number | null };

export const remixNote = async (id: number, persona: string): Promise<RemixResult> => {
  const res = await fetch(`${BASE}/notes/${id}/remix`, {
    method: 'POST',
    headers: withPassword({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ persona }),
  });
  if (res.status === 429) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new RemixLimitError(body.message ?? "You've used today's remixes. Try again tomorrow.");
  }
  await assertOk(res, 'Remix failed');
  const remaining = res.headers.get('X-RateLimit-Remaining');
  return { note: await res.json(), remaining: remaining == null ? null : Number(remaining) };
};

export const restoreOriginal = async (id: number): Promise<Note> => {
  const res = await fetch(`${BASE}/notes/${id}/restore-original`, {
    method: 'POST',
    headers: withPassword(),
  });
  await assertOk(res, 'Restore failed');
  return res.json();
};

export const fetchPersonas = async (): Promise<string[]> => {
  const res = await fetch(`${BASE}/personas`);
  if (!res.ok) throw new Error('Failed to fetch personas');
  return res.json();
};
