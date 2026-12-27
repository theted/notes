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
