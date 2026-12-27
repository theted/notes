// The parts of a browser that the saving code uses, for tests without one. Import this first.
const kept = new Map<string, string>();
let room = Infinity;
let locks: { name: string; mode: string }[] = [];
let waiting: { name: string; go: () => void }[] = [];

const used = () => Array.from(kept).reduce((sum, [k, v]) => sum + k.length + v.length, 0);
export const storage = {
  get length() {
    return kept.size;
  },
  key: (i: number) => Array.from(kept.keys())[i] ?? null,
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (used() - (kept.get(k)?.length ?? 0) + v.length > room) throw new Error('Quota exceeded');
    kept.set(k, v);
  },
  removeItem: (k: string) => void kept.delete(k),
  clear: () => kept.clear(),
};
export const limitStorage = (chars: number) => (room = chars);

export type FakeNote = {
  id: number;
  title: string;
  content: string;
  originalContent: null;
  createdAt: string;
  updatedAt: string;
};

// A server with the same rules as the real one. `lose` drops the next answers after acting on the
// request, and `offline` drops the requests.
export const server = {
  notes: [] as FakeNote[],
  keys: new Map<string, number>(),
  requests: [] as string[],
  offline: false,
  lose: 0,
  clock: 0,
};
const time = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++server.clock)).toISOString();
export const putNote = (title: string, content: string): FakeNote => {
  const at = time();
  const id = server.notes.length + 1;
  const note = { id, title, content, originalContent: null, createdAt: at, updatedAt: at };
  server.notes.push(note);
  return { ...note };
};
export const changeNote = (id: number, content: string) =>
  Object.assign(
    server.notes.find((n) => n.id === id)!,
    { content, updatedAt: time() },
  );

type Body = { title: string; content: string; createKey?: string; baseUpdatedAt?: string };
const answer = (method: string, id: number | null, body: Body): [number, unknown] => {
  const note = server.notes.find((n) => n.id === id);
  if (method === 'POST') {
    const known = server.notes.find((n) => n.id === server.keys.get(body.createKey ?? ''));
    if (known) return [200, known];
    const made = putNote(body.title, body.content);
    if (body.createKey) server.keys.set(body.createKey, made.id);
    return [201, made];
  }
  if (!note) return [404, {}];
  if (method === 'GET') return [200, note];
  if (method === 'DELETE') {
    server.notes = server.notes.filter((n) => n !== note);
    return [204, null];
  }
  if (note.title === body.title && note.content === body.content) return [200, note];
  if (body.baseUpdatedAt !== undefined && body.baseUpdatedAt !== note.updatedAt) {
    return [409, { note }];
  }
  Object.assign(note, { title: body.title, content: body.content, updatedAt: time() });
  return [200, note];
};
const fetchStub = async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET';
  server.requests.push(method);
  if (server.offline) throw new TypeError('Failed to fetch');
  const id = /\/notes\/(\d+)$/.exec(String(url))?.[1];
  const [status, body] = answer(
    method,
    id ? Number(id) : null,
    JSON.parse((init.body as string | undefined) ?? '{}') as Body,
  );
  const text = body === null ? null : JSON.stringify(body);
  if (server.lose > 0) {
    server.lose--;
    throw new TypeError('Failed to fetch');
  }
  return new Response(text, { status });
};

// Other tabs, by the name of the lock each one holds
const openTabs = new Set<string>();
export const openTab = (tab: string) => {
  openTabs.add(tab);
  locks.push({ name: `notes-tab:${tab}`, mode: 'exclusive' });
};
export const closeTab = (tab: string) => {
  const name = `notes-tab:${tab}`;
  openTabs.delete(tab);
  locks = locks.filter((l) => l.name !== name);
  waiting.filter((w) => w.name === name).forEach((w) => w.go());
  waiting = waiting.filter((w) => w.name !== name);
};
const request = async (name: string, ...rest: unknown[]) => {
  const run = rest.at(-1) as () => unknown;
  if (locks.some((l) => l.name === name)) {
    await new Promise<void>((go) => waiting.push({ name, go }));
  }
  const mode = rest.length > 1 ? 'shared' : 'exclusive';
  const lock = { name, mode };
  locks.push(lock);
  await run();
  locks = locks.filter((l) => l !== lock);
};

export const reset = () => {
  kept.clear();
  room = Infinity;
  openTabs.forEach(closeTab);
  Object.assign(server, { notes: [], keys: new Map(), requests: [], offline: false, lose: 0 });
};

const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define('localStorage', storage);
define('sessionStorage', storage);
define('fetch', fetchStub);
define('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout, location: {} }));
define('navigator', { locks: { request, query: async () => ({ held: locks, pending: [] }) } });
// Node's own would keep the test from ending. Tabs talking to each other needs a real browser anyway.
define('BroadcastChannel', undefined);
