import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

// orm.ts reads DB_PATH at import time, so point it at a scratch file before importing anything
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-test-'));
process.env.DB_PATH = path.join(dir, 'notes.db');
process.env.PASSWORD = 'test-default';

const orm = await import('../src/orm.js');
const notes = await import('../src/notes.js');
const ai = await import('../src/ai.js');
const { app } = await import('../src/app.js');
const { asyncHandler, errorHandler } = await import('../src/asyncHandler.js');
const express = (await import('express')).default;

let server: Server;
let base = '';
const call = async (method: string, url: string, body?: unknown) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'x-password': 'pw', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
};

before(async () => {
  await orm.initDb();
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('original_content schema upgrade', () => {
  it('adds the column to an old notes table once and keeps existing rows', async () => {
    const db = new orm.sequelize.constructor({
      dialect: 'sqlite',
      storage: path.join(dir, 'old.db'),
      logging: false,
    }) as typeof orm.sequelize;
    await db.query('CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, content TEXT)');
    await db.query("INSERT INTO notes (title, content) VALUES ('t', 'c')");
    const cols = async () =>
      ((await db.query('PRAGMA table_info(notes)'))[0] as { name: string }[]).map((c) => c.name);
    await orm.ensureColumns(db);
    await orm.ensureColumns(db);
    assert.ok((await cols()).includes('original_content'));
    const [rows] = await db.query('SELECT title, content, original_content FROM notes');
    assert.deepEqual(rows, [{ title: 't', content: 'c', original_content: null }]);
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
    assert.equal(second?.content, 'remix two');
    assert.equal(second?.originalContent, 'first text');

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
    a.get(
      '/boom',
      asyncHandler(async () => {
        throw new Error('db exploded');
      }),
    );
    a.use(errorHandler);
    const s = a.listen(0);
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
