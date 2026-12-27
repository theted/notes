import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAutosave,
  type Saved,
  type SaveResult,
  type SaveState,
  type Text,
} from '../src/lib/autosave';

const T0 = '2026-01-01T00:00:00.000Z';
const start: Text = { title: 'T', content: 'one' };

// A server whose answers each test decides on
const setup = (options: { base?: string | null; start?: Text } = {}) => {
  const calls: { text: Text; base: string | null; answer: (r: SaveResult) => Promise<void> }[] = [];
  const states: SaveState['kind'][] = [];
  let draft: unknown = undefined;
  let hasRoom = true;
  let version = 0;
  const autosave = createAutosave({
    start: options.start ?? start,
    base: options.base === undefined ? T0 : options.base,
    save: (text, base) =>
      new Promise((resolve) => {
        calls.push({
          text,
          base,
          answer: async (r) => {
            resolve(r);
            await settle();
          },
        });
      }),
    onDraft: (d) => {
      draft = d;
      return hasRoom;
    },
    delay: 900,
    retryDelays: [2000, 5000],
  });
  autosave.subscribe(() => states.push(autosave.state().kind));
  const saved = (text: Text): SaveResult => ({
    kind: 'saved',
    note: { ...text, id: 1, updatedAt: `v${++version}` },
  });
  const setRoom = (next: boolean) => (hasRoom = next);
  return { autosave, calls, states, saved, setRoom, draft: () => draft };
};
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

describe('autosave', () => {
  it('saves once, after a pause in typing', async () => {
    const { autosave, calls, states, saved, draft } = setup();
    autosave.edit({ title: 'T', content: 'one t' });
    mock.timers.tick(500);
    autosave.edit({ title: 'T', content: 'one two' });
    mock.timers.tick(500);
    assert.equal(calls.length, 0);
    assert.deepEqual(draft(), { title: 'T', content: 'one two', base: T0 });
    mock.timers.tick(400);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].base, T0);
    await calls[0].answer(saved(calls[0].text));
    assert.deepEqual(states, ['waiting', 'waiting', 'saving', 'saved']);
    assert.equal(draft(), null);
  });

  it('never runs two saves at once, and sends what was typed meanwhile next', async () => {
    const { autosave, calls, saved } = setup();
    autosave.edit({ title: 'T', content: 'a' });
    mock.timers.tick(900);
    autosave.edit({ title: 'T', content: 'ab' });
    mock.timers.tick(5000);
    assert.equal(calls.length, 1);
    await calls[0].answer(saved(calls[0].text));
    mock.timers.tick(900);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].text.content, 'ab');
    assert.equal(calls[1].base, 'v1', 'builds on the version just saved');
  });

  it('keeps trying after a failure, and keeps the text on the device', async () => {
    const { autosave, calls, saved, draft } = setup();
    autosave.edit({ title: 'T', content: 'offline' });
    mock.timers.tick(900);
    await calls[0].answer({ kind: 'failed' });
    assert.equal(autosave.state().kind, 'retrying');
    assert.ok(draft());
    mock.timers.tick(2000);
    await calls[1].answer({ kind: 'failed' });
    mock.timers.tick(4999);
    assert.equal(calls.length, 2);
    mock.timers.tick(1);
    await calls[2].answer(saved(calls[2].text));
    assert.equal(autosave.state().kind, 'saved');
    assert.equal(draft(), null);
  });

  it('flush saves right away, including text typed during a running save', async () => {
    const { autosave, calls, saved } = setup();
    autosave.edit({ title: 'T', content: 'a' });
    mock.timers.tick(900);
    autosave.edit({ title: 'T', content: 'ab' });
    const flushed = autosave.flush();
    await calls[0].answer(saved(calls[0].text));
    assert.equal(calls.length, 2);
    await calls[1].answer(saved(calls[1].text));
    await flushed;
    assert.ok(autosave.isClean());
  });

  it('stops on a conflict until one side is chosen', async () => {
    const theirs: Saved = { id: 1, title: 'T', content: 'theirs', updatedAt: 'v9' };
    for (const keep of ['mine', 'theirs'] as const) {
      const { autosave, calls } = setup();
      autosave.edit({ title: 'T', content: 'mine' });
      mock.timers.tick(900);
      await calls[0].answer({ kind: 'conflict', theirs });
      autosave.edit({ title: 'T', content: 'mine, longer' });
      mock.timers.tick(60_000);
      assert.equal(calls.length, 1);
      const text = autosave.resolve(keep);
      await settle();
      if (keep === 'theirs') {
        assert.equal(text.content, 'theirs');
        assert.equal(calls.length, 1);
        assert.equal(autosave.state().kind, 'saved');
      } else {
        assert.equal(calls[1].text.content, 'mine, longer');
        assert.equal(calls[1].base, 'v9');
      }
    }
  });

  it('says so when the browser has no room for the text, also while it keeps retrying', async () => {
    const { autosave, calls, saved, states, setRoom } = setup();
    autosave.edit({ title: 'T', content: 'a' });
    mock.timers.tick(900);
    await calls[0].answer({ kind: 'failed' });
    assert.equal(autosave.isKept(), true);
    const told = states.length;
    setRoom(false);
    autosave.edit({ title: 'T', content: 'a longer text' });
    assert.equal(autosave.isKept(), false);
    assert.equal(states.length, told + 1);
    mock.timers.tick(2000);
    await calls[1].answer(saved(calls[1].text));
    assert.equal(autosave.isKept(), true);
  });

  it("doesn't create a note until something is typed", () => {
    const { autosave, calls, draft } = setup({ base: null, start: { title: '', content: '' } });
    autosave.edit({ title: ' ', content: '\n' });
    mock.timers.tick(10_000);
    assert.equal(calls.length, 0);
    assert.equal(draft(), null);
    autosave.edit({ title: 'Hi', content: '' });
    mock.timers.tick(900);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].base, null);
  });

  it('waits for a change after the server refused the text', async () => {
    const { autosave, calls } = setup();
    autosave.edit({ title: 'T', content: 'too long' });
    mock.timers.tick(900);
    await calls[0].answer({ kind: 'refused', message: 'full' });
    mock.timers.tick(60_000);
    assert.equal(calls.length, 1);
    autosave.edit({ title: 'T', content: 'short' });
    mock.timers.tick(900);
    assert.equal(calls.length, 2);
  });

  it('takes over a newer version only while nothing is unsaved', () => {
    const newer: Saved = { id: 1, title: 'T', content: 'newer', updatedAt: 'v5' };
    const clean = setup().autosave;
    assert.equal(clean.adopt(newer), true);
    assert.equal(clean.text().content, 'newer');
    const dirty = setup().autosave;
    dirty.edit({ title: 'T', content: 'typing' });
    assert.equal(dirty.adopt(newer), false);
    assert.equal(dirty.text().content, 'typing');
  });
});
