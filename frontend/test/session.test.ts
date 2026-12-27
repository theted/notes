import { after, afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  changeNote,
  closeTab,
  limitStorage,
  openTab,
  putNote,
  reset,
  server,
  storage,
} from './browser';
import { queryClient } from '../src/queryClient';
import { countOtherTabs, joinTabs, onTabClosed } from '../src/lib/tabs';
import {
  flushAll,
  forgetSessions,
  hasOwnText,
  hasUnsaved,
  hasUnsavedHere,
  leaveSession,
  openSession,
  recoverDrafts,
  removeNote,
} from '../src/lib/session';

const content = () => server.notes.map((n) => n.content);
const draftNames = () =>
  Array.from({ length: storage.length }, (_, i) => storage.key(i)!)
    .filter((name) => name.startsWith('noteDraft:'))
    .sort();
// A draft as another tab writes it
const writeAs = (tab: string, id: number | 'new', text: object) =>
  storage.setItem(
    `noteDraft:${id}:${tab}`,
    JSON.stringify({
      title: 'T',
      base: null,
      at: Date.now(),
      key: `key-${tab}`,
      sent: [],
      ...text,
    }),
  );

await joinTabs(async () => false);
beforeEach(reset);
afterEach(forgetSessions);
// Its timers would keep the test running for half an hour
after(() => queryClient.clear());

describe('unsaved text in several tabs', () => {
  it("saving in one tab leaves another tab's unsaved text alone", async () => {
    const note = putNote('T', 'base');
    openTab('other');
    await countOtherTabs();
    writeAs('other', note.id, { content: 'theirs', base: note.updatedAt });
    const session = openSession(note);
    session.edit({ title: 'T', content: 'mine' });
    assert.equal(draftNames().length, 2);
    await session.flush();
    assert.deepEqual(content(), ['mine']);
    assert.deepEqual(draftNames(), [`noteDraft:${note.id}:other`]);
  });

  it('saves new notes left by two closed tabs, once each', async () => {
    writeAs('otherA', 'new', { title: 'First', content: 'a' });
    writeAs('otherB', 'new', { title: 'Second', content: 'b' });
    const { saved } = await recoverDrafts();
    assert.deepEqual(saved.sort(), ['First', 'Second']);
    assert.deepEqual(content().sort(), ['a', 'b']);
    assert.deepEqual(draftNames(), []);
  });

  it('also while another new note is being started here', async () => {
    openSession(null);
    writeAs('otherD', 'new', { title: 'Left', content: 'a' });
    assert.deepEqual((await recoverDrafts()).saved, ['Left']);
  });

  it('leaves the text of an open tab to that tab, and takes over once it closes', async () => {
    openTab('other');
    writeAs('other', 'new', { content: 'still writing' });
    const closed = new Promise<void>((resolve) => onTabClosed(resolve));
    assert.deepEqual((await recoverDrafts()).saved, []);
    assert.equal(server.notes.length, 0);
    closeTab('other');
    await closed;
    assert.deepEqual((await recoverDrafts()).saved, ['T']);
    assert.deepEqual(content(), ['still writing']);
  });

  it('shows both versions when the note has changed since the other tab closed', async () => {
    const note = putNote('T', 'base');
    writeAs('other', note.id, { content: 'left behind', base: note.updatedAt });
    changeNote(note.id, 'newer');
    assert.deepEqual((await recoverDrafts()).differing, [{ id: note.id, title: 'T' }]);
    assert.ok(hasOwnText(note.id));
    const session = openSession({ ...server.notes[0] });
    assert.equal(session.text().content, 'left behind');
    await session.flush();
    assert.equal(session.state().kind, 'conflict');
    session.resolve('mine');
    await session.flush();
    assert.deepEqual(content(), ['left behind']);
    assert.deepEqual(draftNames(), []);
  });

  it('deleting a note also drops what a closed tab had left for it', async () => {
    const note = putNote('T', 'base');
    writeAs('other', note.id, { content: 'left behind', base: note.updatedAt });
    changeNote(note.id, 'newer');
    await removeNote(note.id);
    await recoverDrafts();
    assert.deepEqual(content(), []);
  });
});

describe('what signing out would lose', () => {
  it('counts text waiting on this device, from any tab', () => {
    assert.equal(hasUnsaved(), false);
    openTab('other');
    writeAs('other', 5, { content: 'theirs' });
    assert.equal(hasUnsaved(), true);
    assert.equal(hasUnsavedHere(), false, 'but closing this tab loses none of it');
  });

  it('counts text in this tab even if the browser has no room for it', async () => {
    const note = putNote('T', 'base');
    server.offline = true;
    limitStorage(10);
    const session = openSession(note);
    session.edit({ title: 'T', content: 'typed' });
    await session.flush();
    assert.equal(session.isKept(), false);
    assert.equal(hasUnsaved(), true);
    assert.equal(hasUnsavedHere(), true);
    limitStorage(Infinity);
    session.edit({ title: 'T', content: 'typed on' });
    assert.equal(session.isKept(), true);
    server.offline = false;
    await flushAll();
    assert.equal(hasUnsaved(), false);
  });
});

describe('answers that get lost', () => {
  it('makes a new note once', async () => {
    const session = openSession(null);
    session.edit({ title: 'New', content: 'typed' });
    server.lose = 1;
    await session.flush();
    assert.equal(session.state().kind, 'retrying');
    session.edit({ title: 'New', content: 'typed and more' });
    await session.flush();
    assert.equal(session.state().kind, 'saved');
    assert.deepEqual(content(), ['typed and more']);
  });

  it('makes a new note once when the tab closed before the answer', async () => {
    server.keys.set('key-other', putNote('T', 'typed').id);
    writeAs('other', 'new', { content: 'typed and more' });
    await recoverDrafts();
    assert.deepEqual(content(), ['typed and more']);
  });

  it("doesn't take its own earlier text for somebody else's", async () => {
    const note = putNote('T', 'base');
    const session = openSession(note);
    server.lose = 1;
    session.edit({ title: 'T', content: 'one' });
    await session.flush();
    assert.deepEqual(content(), ['one']);
    session.edit({ title: 'T', content: 'one two' });
    // One that never arrives in between
    server.offline = true;
    await session.flush();
    server.offline = false;
    session.edit({ title: 'T', content: 'one two three' });
    await session.flush();
    assert.equal(session.state().kind, 'saved');
    assert.deepEqual(content(), ['one two three']);
  });

  it('nor after the tab was closed in the middle of it', async () => {
    const note = putNote('T', 'base');
    const session = openSession(note);
    session.edit({ title: 'T', content: 'one' });
    server.lose = 1;
    await session.flush();
    session.edit({ title: 'T', content: 'one two' });
    // What this tab has kept, as the next one finds it
    const kept = storage.getItem(draftNames()[0])!;
    forgetSessions();
    storage.setItem(`noteDraft:${note.id}:otherC`, kept);
    assert.deepEqual((await recoverDrafts()).saved, ['T']);
    assert.deepEqual(content(), ['one two']);
  });

  it('but still asks when somebody else changed the note meanwhile', async () => {
    const session = openSession(null);
    session.edit({ title: 'New', content: 'typed' });
    server.lose = 1;
    await session.flush();
    changeNote(1, 'changed on the phone');
    session.edit({ title: 'New', content: 'typed and more' });
    await session.flush();
    assert.equal(session.state().kind, 'conflict');
    assert.deepEqual(content(), ['changed on the phone']);
    session.resolve('mine');
    await session.flush();
    assert.deepEqual(content(), ['typed and more']);
    await leaveSession(session);
    assert.equal(hasUnsaved(), false);
  });
});
