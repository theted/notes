import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { dir, startApp } from './helpers.js';

const { orm, call, stop } = await startApp();
const notes = await import('../src/notes.js');
const ai = await import('../src/ai.js');
const { errorHandler } = await import('../src/errors.js');
const express = (await import('express')).default;

after(stop);

describe('upgrading an old database', () => {
  it('adds the missing columns to the notes table once and keeps existing rows', async () => {
    const db = new orm.sequelize.constructor({
      dialect: 'sqlite',
      storage: path.join(dir, 'old.db'),
      logging: false,
    }) as typeof orm.sequelize;
    await db.query(
      'CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, content TEXT, user_id INTEGER)',
    );
    await db.query(
      "INSERT INTO notes (title, content, user_id) VALUES ('t', 'c', 1), ('t', 'd', 1)",
    );
    const cols = async () =>
      ((await db.query('PRAGMA table_info(notes)'))[0] as { name: string }[]).map((c) => c.name);
    await orm.ensureColumns(db);
    await orm.ensureColumns(db);
    assert.deepEqual((await cols()).slice(-2), ['original_content', 'create_key']);
    const [rows] = await db.query('SELECT title, content, original_content, create_key FROM notes');
    assert.deepEqual(rows, [
      { title: 't', content: 'c', original_content: null, create_key: null },
      { title: 't', content: 'd', original_content: null, create_key: null },
    ]);
  });
});

describe('remix keeps the original', () => {
  it('stores the pre-remix text, keeps the first one across remixes, and restores it', async () => {
    const created = await call('POST', '/api/notes', { title: 'T', content: 'first text' });
    assert.equal(created.status, 201);
    assert.equal(created.json.originalContent, null);
    const id = created.json.id as number;
    const uid = (await call('GET', '/api/auth')).json.userId as number;

    await notes.remixNoteContent(id, 'remix one', uid);
    const second = await notes.remixNoteContent(id, 'remix two', uid);
    assert.ok(second && !('conflict' in second));
    assert.equal(second.content, 'remix two');
    assert.equal(second.originalContent, 'first text');

    // survives a "reload": a fresh GET still has it
    const fetched = await call('GET', `/api/notes/${id}`);
    assert.equal(fetched.json.originalContent, 'first text');

    const restored = await call('POST', `/api/notes/${id}/restore-original`);
    assert.equal(restored.status, 200);
    assert.equal(restored.json.content, 'first text');
    assert.equal(restored.json.originalContent, 'remix two');
  });

  it('restore swaps, so hand edits made after a remix are not lost', async () => {
    const created = await call('POST', '/api/notes', { title: 'T', content: 'before' });
    const id = created.json.id as number;
    const uid = (await call('GET', '/api/auth')).json.userId as number;
    assert.equal((await call('POST', `/api/notes/${id}/restore-original`)).status, 409);
    await notes.remixNoteContent(id, 'remixed', uid);
    await call('PUT', `/api/notes/${id}`, { title: 'T', content: 'my edit' });
    const r1 = await call('POST', `/api/notes/${id}/restore-original`);
    assert.equal(r1.json.content, 'before');
    assert.equal(r1.json.originalContent, 'my edit');
    const r2 = await call('POST', `/api/notes/${id}/restore-original`);
    assert.equal(r2.json.content, 'my edit');
    assert.equal(r2.json.originalContent, 'before');
  });
});

describe('async route errors', () => {
  it('reach the error handler as a JSON 500', async () => {
    const a = express();
    a.get('/boom', async () => {
      throw new Error('db exploded');
    });
    a.use(errorHandler);
    const s = a.listen(0, '127.0.0.1');
    await once(s, 'listening');
    const orig = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/boom`);
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { error: 'Internal server error' });
    } finally {
      console.error = orig;
      s.close();
    }
  });
});

describe('persona names', () => {
  it('load known personas and reject traversal', () => {
    assert.ok(ai.loadPersona('zen'));
    assert.equal(ai.loadPersona('../../package'), null);
    assert.equal(ai.loadPersona('../personas/zen'), null);
    assert.equal(ai.loadPersona('zen/../zen'), null);
    assert.equal(ai.loadPersona('/etc/passwd'), null);
    assert.equal(ai.loadPersona(''), null);
  });
});

describe('ai health probe cache', () => {
  it('reuses a result within the ttl, shares in-flight calls, refreshes after', async () => {
    let calls = 0;
    let t = 0;
    const probe = createProbe(() => {
      calls++;
      return Promise.resolve({ ok: false, error: 'x' });
    });
    function createProbe(fn: () => Promise<{ ok: boolean; error?: string }>) {
      return ai.createCachedProbe(fn, 1000, () => t);
    }
    await Promise.all([probe(), probe(), probe()]);
    assert.equal(calls, 1);
    t = 999;
    await probe();
    assert.equal(calls, 1);
    t = 1000;
    await probe();
    assert.equal(calls, 2);
  });
});
