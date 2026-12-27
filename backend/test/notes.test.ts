import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helpers.js';

const { orm, call, stop } = await startApp();
after(stop);

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const titles = async () =>
  ((await call('GET', '/api/notes')).json as { title: string }[]).map((n) => n.title);

describe('note times', () => {
  it('come back as ISO times, also right after creating a note', async () => {
    const { json } = await call('POST', '/api/notes', { title: 'fresh', content: '' });
    assert.match(json.createdAt, ISO);
    assert.match(json.updatedAt, ISO);
    assert.ok(Math.abs(Date.now() - Date.parse(json.updatedAt)) < 5000);
    await call('DELETE', `/api/notes/${json.id}`);
  });

  it("sort newest first, whichever of the two stored formats they're in", async () => {
    const { userId } = (await call('GET', '/api/auth')).json;
    // SQLite's format is what the app wrote for new notes before; the edited one has ISO
    const row = (title: string, time: string) => ({
      title,
      content: '',
      user_id: userId as number,
      created_at: time,
      updated_at: time,
    });
    await orm.NoteModel.bulkCreate([
      row('written at noon', '2026-03-01 12:00:00'),
      row('edited at nine', '2026-03-01T09:00:00.000Z'),
      row('written at eight', '2026-03-01 08:00:00'),
    ]);
    assert.deepEqual(await titles(), ['written at noon', 'edited at nine', 'written at eight']);
    const list = (await call('GET', '/api/notes')).json as { updatedAt: string }[];
    assert.equal(list[0].updatedAt, '2026-03-01T12:00:00.000Z');
  });
});

describe('saving over a newer version', () => {
  const create = async (content: string) =>
    (await call('POST', '/api/notes', { title: 'T', content })).json as {
      id: number;
      updatedAt: string;
    };
  const save = (id: number, content: string, baseUpdatedAt?: string) =>
    call('PUT', `/api/notes/${id}`, { title: 'T', content, baseUpdatedAt });

  it('refuses a save that started from an older version, and hands back the current note', async () => {
    const { id, updatedAt } = await create('v1');
    assert.equal((await save(id, 'from the phone', updatedAt)).status, 200);
    const stale = await save(id, 'from the laptop', updatedAt);
    assert.equal(stale.status, 409);
    assert.equal(stale.json.note.content, 'from the phone');
    assert.equal((await call('GET', `/api/notes/${id}`)).json.content, 'from the phone');
    // Told about the newer version, the laptop can still choose its own text
    assert.equal((await save(id, 'from the laptop', stale.json.note.updatedAt)).status, 200);
  });

  it('lets only one of two saves from the same version through', async () => {
    const { id, updatedAt } = await create('v1');
    const saves = await Promise.all([save(id, 'a', updatedAt), save(id, 'b', updatedAt)]);
    assert.deepEqual(saves.map((s) => s.status).sort(), [200, 409]);
  });

  it('works as before without a base version', async () => {
    const { id } = await create('v1');
    assert.equal((await save(id, 'v2')).status, 200);
    assert.equal((await save(id, 'v3')).json.content, 'v3');
  });

  it("doesn't touch the time when nothing changed", async () => {
    const { id, updatedAt } = await create('same');
    assert.equal((await save(id, 'same')).json.updatedAt, updatedAt);
  });

  it('works on a row that still has the old time format', async () => {
    const { id } = await create('v1');
    await orm.NoteModel.update({ updated_at: '2026-03-01 12:00:00' }, { where: { id } });
    const { updatedAt } = (await call('GET', `/api/notes/${id}`)).json;
    assert.equal((await save(id, 'v2', updatedAt)).status, 200);
  });

  it("doesn't let a slow remix overwrite an edit made meanwhile", async () => {
    const { userId } = (await call('GET', '/api/auth')).json;
    const { remixNoteContent } = await import('../src/notes.js');
    const { id } = await create('before');
    await save(id, 'edited while the AI was busy');
    const result = await remixNoteContent(id, 'remixed', userId, 'before');
    assert.ok(result && 'conflict' in result);
    assert.equal(
      (await call('GET', `/api/notes/${id}`)).json.content,
      'edited while the AI was busy',
    );
  });
});

describe('the note list', () => {
  it('has a one-line preview, and leaves out the excerpts when asked', async () => {
    await call('POST', '/api/notes', { title: 'Listed', content: '# Hello\n\n- [ ] *world*' });
    const [full] = (await call('GET', '/api/notes')).json;
    assert.equal(full.preview, 'Hello world');
    assert.equal(full.excerpt, '# Hello\n\n- [ ] *world*');
    const [brief] = (await call('GET', '/api/notes?brief=1')).json;
    assert.deepEqual(Object.keys(brief).sort(), ['id', 'preview', 'title', 'updatedAt']);
  });
});

describe('creating a note with a key', () => {
  const create = (content: string, createKey: string, options = {}) =>
    call('POST', '/api/notes', { title: 'Keyed', content, createKey }, options);
  const keyed = async () => (await titles()).filter((t) => t === 'Keyed').length;

  it('makes it once, however often the request arrives', async () => {
    const first = await create('typed', 'key-1');
    assert.equal(first.status, 201);
    const again = await create('typed and more', 'key-1');
    assert.equal(again.status, 200);
    assert.equal(again.json.id, first.json.id);
    assert.equal(again.json.content, 'typed', 'what the note holds by now, not what was sent');
    assert.equal(await keyed(), 1);
  });

  it('also when the requests overlap', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => create('x', 'key-2')));
    assert.equal(new Set(all.map((r) => r.json.id)).size, 1);
    assert.deepEqual(all.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
  });

  it('keeps notebooks apart, and notes without a key too', async () => {
    const mine = await create('mine', 'key-3');
    const theirs = await create('theirs', 'key-3', { password: 'another notebook here' });
    assert.equal(theirs.status, 201);
    assert.notEqual(theirs.json.id, mine.json.id);
    const before = await keyed();
    for (let i = 0; i < 2; i++) await call('POST', '/api/notes', { title: 'Keyed', content: '' });
    assert.equal(await keyed(), before + 2);
  });

  it('gives a new note one time for created and updated', async () => {
    const { json } = await create('same moment', 'key-4');
    assert.equal(json.createdAt, json.updatedAt);
  });
});
