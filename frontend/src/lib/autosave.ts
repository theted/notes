// Saves a note while it's being written. One save runs at a time, so an older text can never land
// after a newer one, and every save says which version it started from.
export type Text = { title: string; content: string };
export type Saved = Text & { id: number; updatedAt: string };

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'waiting' }
  | { kind: 'saving' }
  // Will try again on its own
  | { kind: 'retrying' }
  // Won't work until the text changes, e.g. because the notebook is full
  | { kind: 'refused'; message: string }
  | { kind: 'conflict'; theirs: Saved };

export type SaveResult =
  | { kind: 'saved'; note: Saved }
  | { kind: 'conflict'; theirs: Saved }
  | { kind: 'refused'; message: string }
  | { kind: 'failed' };

type Options = {
  start: Text;
  // The version on the server, or null for a note that doesn't exist yet
  base: string | null;
  save: (text: Text, base: string | null) => Promise<SaveResult>;
  // Called with the text whenever it isn't on the server yet, and with null once it is
  onDraft?: (draft: (Text & { base: string | null }) | null) => void;
  delay?: number;
  retryDelays?: readonly number[];
};

const sameText = (a: Text, b: Text): boolean => a.title === b.title && a.content === b.content;

export type Autosave = ReturnType<typeof createAutosave>;

export const createAutosave = ({
  start,
  base: startBase,
  save,
  onDraft,
  delay = 900,
  retryDelays = [2_000, 5_000, 15_000, 30_000],
}: Options) => {
  let text = start;
  let savedText = start;
  let base = startBase;
  let state: SaveState = { kind: 'saved' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let failures = 0;
  let touched = false;
  let stopped = false;
  const listeners = new Set<() => void>();

  const setState = (next: SaveState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const isBlank = () => base === null && !text.title.trim() && !text.content.trim();
  const isClean = () => sameText(text, savedText);
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
  };

  const attempt = async (): Promise<void> => {
    if (stopped || isBlank() || state.kind === 'conflict') return;
    if (isClean()) {
      if (state.kind === 'saved') return;
      onDraft?.(null);
      setState({ kind: 'saved' });
      return;
    }
    const sending = text;
    setState({ kind: 'saving' });
    let result: SaveResult;
    try {
      result = await save(sending, base);
    } catch {
      result = { kind: 'failed' };
    }
    if (stopped) return;
    if (result.kind === 'saved') {
      failures = 0;
      base = result.note.updatedAt;
      savedText = sending;
      if (isClean()) {
        onDraft?.(null);
        setState({ kind: 'saved' });
      } else {
        onDraft?.({ ...text, base });
        setState({ kind: 'waiting' });
        schedule(delay);
      }
    } else if (result.kind === 'conflict') {
      setState(result);
    } else if (result.kind === 'refused') {
      // Typed on since? Then the newer text gets its own try
      setState(result);
      if (text !== sending) schedule(delay);
    } else {
      setState({ kind: 'retrying' });
      schedule(retryDelays[Math.min(failures, retryDelays.length - 1)]);
      failures++;
    }
  };

  const run = (): Promise<void> => {
    clearTimeout(timer);
    running ??= attempt().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    edit: (next: Text) => {
      if (stopped || sameText(next, text)) return;
      text = next;
      touched = true;
      if (isClean() && !running) {
        clearTimeout(timer);
        onDraft?.(null);
        if (state.kind !== 'conflict') setState({ kind: 'saved' });
        return;
      }
      if (isBlank()) {
        clearTimeout(timer);
        onDraft?.(null);
        setState({ kind: 'saved' });
        return;
      }
      onDraft?.({ ...text, base });
      if (state.kind === 'conflict') return;
      // While retrying, keep that rhythm instead of trying on every pause in typing
      if (state.kind === 'retrying') return;
      if (state.kind !== 'saving') setState({ kind: 'waiting' });
      schedule(delay);
    },
    // Saves now. Resolves once everything typed so far is saved, or can't be.
    flush: async () => {
      await run();
      if (state.kind === 'waiting') await run();
    },
    // Takes over a version that arrived from the server while nothing was being edited
    adopt: (note: Saved): boolean => {
      if (!isClean() || running || base === note.updatedAt) return false;
      text = { title: note.title, content: note.content };
      savedText = text;
      base = note.updatedAt;
      return true;
    },
    // Settles a conflict by keeping one side. Returns the text to go on with.
    resolve: (keep: 'mine' | 'theirs'): Text => {
      if (state.kind !== 'conflict') return text;
      const { theirs } = state;
      base = theirs.updatedAt;
      savedText = { title: theirs.title, content: theirs.content };
      if (keep === 'theirs') {
        text = savedText;
        onDraft?.(null);
        setState({ kind: 'saved' });
      } else {
        setState({ kind: 'waiting' });
        void run();
      }
      return text;
    },
    // For useSyncExternalStore, with `state` as the snapshot
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    text: () => text,
    base: () => base,
    state: () => state,
    isClean,
    isBlank,
    // For a notebook that's being closed: nothing is saved from here on
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
    // Something was typed since this was opened
    isTouched: () => touched,
  };
};
