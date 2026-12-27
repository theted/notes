// The app can be open in several tabs, and each keeps its own unsaved text (lib/drafts.ts). This says
// which of them are still there: every tab holds a lock named after itself until it closes or crashes.
const LOCK = 'notes-tab:';

export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

// New with every page load, so a duplicated tab gets a name of its own
export const TAB = randomId();

const others = new Set<string>();
const listeners = new Set<() => void>();
// Browsers only offer locks over https and on localhost
let canTell = false;

// Undefined if this browser can't say
export const isTabOpen = (tab: string): boolean | undefined =>
  tab === TAB || (canTell ? others.has(tab) : undefined);

export const onTabClosed = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

// Another tab showed a sign of life: count it as open until its lock is free
export const noticeTab = (tab: string): void => {
  if (!canTell || tab === TAB || others.has(tab)) return;
  others.add(tab);
  const gone = () => {
    others.delete(tab);
    listeners.forEach((listener) => listener());
  };
  // Shared, so that every tab waiting for this one gets it
  navigator.locks.request(LOCK + tab, { mode: 'shared' }, gone).catch(gone);
};

// Looks which tabs are open now, and says how many besides this one
export const countOtherTabs = async (): Promise<number> => {
  if (!canTell) return 0;
  const { held = [] } = await navigator.locks.query();
  const tabs = held
    .filter(({ name, mode }) => mode === 'exclusive' && name?.startsWith(LOCK))
    .map(({ name }) => name!.slice(LOCK.length))
    .filter((tab) => tab !== TAB);
  tabs.forEach(noticeTab);
  return tabs.length;
};

type Message = { ask: string } | { answer: string; unsaved: boolean };
let channel: BroadcastChannel | undefined;

// Lets the other tabs know that this one is here. `save` saves what is being written in this tab, and
// says whether anything is left that couldn't be.
export const joinTabs = async (save: () => Promise<boolean>): Promise<void> => {
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('notes-tabs');
    channel.addEventListener('message', ({ data }: MessageEvent<Message>) => {
      if (!('ask' in data)) return;
      void save().then((unsaved) => channel?.postMessage({ answer: data.ask, unsaved }));
    });
  }
  // Missing without https, whatever the types say
  const locks = navigator.locks as LockManager | undefined;
  if (!locks) return;
  try {
    await new Promise<void>((joined, refused) => {
      const untilClosed = () => {
        joined();
        return new Promise<never>(() => {});
      };
      locks.request(LOCK + TAB, untilClosed).catch(refused);
    });
    canTell = true;
    await countOtherTabs();
  } catch {
    // Not allowed here: drafts go by their age instead
    canTell = false;
  }
};

// A tab the browser has put to sleep never answers, but what it hasn't saved is among the drafts
const PATIENCE_MS = 2_000;

// Has the other tabs save what is being written in them. True if one of them couldn't.
export const askOtherTabsToSave = async (): Promise<boolean> => {
  let missing = canTell ? await countOtherTabs() : Infinity;
  const line = channel;
  if (!line || missing === 0) return false;
  return new Promise((resolve) => {
    const id = randomId();
    let unsaved = false;
    const done = () => {
      clearTimeout(timer);
      line.removeEventListener('message', hear);
      resolve(unsaved);
    };
    const hear = ({ data }: MessageEvent<Message>) => {
      if (!('answer' in data) || data.answer !== id) return;
      unsaved ||= data.unsaved;
      missing--;
      if (missing <= 0) done();
    };
    const timer = setTimeout(done, canTell ? PATIENCE_MS : PATIENCE_MS / 4);
    line.addEventListener('message', hear);
    line.postMessage({ ask: id } satisfies Message);
  });
};
