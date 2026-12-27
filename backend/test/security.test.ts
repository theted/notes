import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { quietly, startApp } from './helpers.js';

// A stand-in for OpenAI; the SDK reads OPENAI_BASE_URL when a client is made
let reply: () => { status: number; body: unknown } = () => ({ status: 500, body: {} });
let prompts = 0;
const openai = http.createServer((req, res) => {
  req.resume().on('end', () => {
    prompts++;
    const { status, body } = reply();
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
});
const answer = (content: string, finish_reason = 'stop') => ({
  status: 200,
  body: { choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] },
});

let app: Awaited<ReturnType<typeof startApp>>;
before(async () => {
  app = await startApp();
  await new Promise<void>((done) => openai.listen(0, '127.0.0.1', done));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(openai.address() as AddressInfo).port}/v1`;
  process.env.OPENAI_API_KEY = 'sk-test-only';
});
after(async () => {
  openai.close();
  await app.stop();
});

const newNote = async (content: string, options = {}) =>
  (await app.call('POST', '/api/notes', { title: 'T', content }, options)).json.id as number;

describe('notebooks are separate', () => {
  it("answers 404 for every way of reaching another notebook's note", async () => {
    const id = await newNote('mine');
    const other = { password: 'somebody else entirely', ip: '203.0.113.2' };
    assert.equal((await app.call('GET', `/api/notes/${id}`, undefined, other)).status, 404);
    const put = await app.call('PUT', `/api/notes/${id}`, { title: 'x', content: 'x' }, other);
    assert.equal(put.status, 404);
    assert.equal((await app.call('DELETE', `/api/notes/${id}`, undefined, other)).status, 404);
    const remix = await app.call('POST', `/api/notes/${id}/remix`, { persona: 'zen' }, other);
    assert.equal(remix.status, 404);
    const restore = await app.call('POST', `/api/notes/${id}/restore-original`, undefined, other);
    assert.equal(restore.status, 404);
    assert.deepEqual((await app.call('GET', '/api/notes', undefined, other)).json, []);
    assert.equal((await app.call('GET', `/api/notes/${id}`)).json.content, 'mine');
  });

  it('asks for a password everywhere notes are involved', async () => {
    for (const [method, url] of [
      ['GET', '/api/auth'],
      ['GET', '/api/notes'],
      ['GET', '/api/notes/1'],
      ['POST', '/api/notes'],
      ['PUT', '/api/notes/1'],
      ['DELETE', '/api/notes/1'],
      ['POST', '/api/notes/1/remix'],
      ['POST', '/api/notes/1/restore-original'],
      ['GET', '/api/ai/health'],
    ]) {
      const { status } = await app.call(method, url, undefined, { password: '' });
      assert.equal(status, 401, `${method} ${url}`);
    }
  });
});

describe('password guessing', () => {
  const auth = (password: string, ip: string) =>
    app.call('GET', '/api/auth', undefined, { password, ip });

  it('stops a client after 10 unknown passwords, even in parallel', async () => {
    const ip = '198.51.100.7';
    const tries = await Promise.all(
      Array.from({ length: 25 }, (_, i) => auth(`unknown password ${i}`, ip)),
    );
    assert.equal(tries.filter((r) => r.status === 200).length, 10);
    assert.equal(tries.filter((r) => r.status === 429).length, 15);
    assert.ok(Number(tries.find((r) => r.status === 429)?.headers.get('retry-after')) > 0);
  });

  it('answers a blocked client the same for a real password as for a wrong one', async () => {
    await auth('the real password', '198.51.100.20');
    const ip = '198.51.100.8';
    for (let i = 0; i < 10; i++) await auth(`wrong password ${i}`, ip);
    const real = await auth('the real password', ip);
    const wrong = await auth('one more wrong one', ip);
    assert.equal(real.status, 429);
    assert.deepEqual(real.json, wrong.json);
  });

  it('keeps a client that is already signed in working', async () => {
    const ip = '198.51.100.9';
    await auth('signed in before', '198.51.100.21');
    assert.equal((await auth('signed in before', ip)).status, 200);
    for (let i = 0; i < 12; i++) await auth(`typo number ${i}`, ip);
    assert.equal((await auth('signed in before', ip)).status, 200);
  });

  it('counts a new notebook as an unknown password even after it is used again', async () => {
    const ip = '198.51.100.10';
    for (let i = 0; i < 10; i++) {
      await auth(`fresh notebook ${i}`, ip);
      await auth(`fresh notebook ${i}`, ip);
    }
    assert.equal((await auth('fresh notebook 10', ip)).status, 429);
  });

  it('lets one more password through every 6 minutes, so nobody waits an hour', async () => {
    const { createGuessLimit } = await import('../src/guessLimit.js');
    const MINUTE = 60_000;
    let now = 0;
    const limit = createGuessLimit(10, 60 * MINUTE, () => now);
    for (let i = 0; i < 10; i++) assert.equal(limit.attempt('ip', `typo ${i}`), 0);
    assert.equal(limit.attempt('ip', 'the right one'), 6 * 60);
    now = 6 * MINUTE;
    assert.equal(limit.attempt('ip', 'the right one'), 0);
    assert.equal(limit.attempt('ip', 'one more typo'), 6 * 60);
    limit.worked('ip', 'the right one');
    assert.equal(limit.attempt('ip', 'the right one'), 0, 'from then on it always works');

    let tried = 0;
    for (; now <= 24 * 60 * MINUTE; now += MINUTE) {
      if (!limit.attempt('ip', `guess ${now}`)) tried++;
    }
    assert.ok(tried <= 240, `${tried} in a day: no more than 10 an hour`);
  });

  it('treats a whole IPv6 /64 as one client', async () => {
    const { clientKey } = await import('../src/guessLimit.js');
    assert.equal(clientKey('2001:db8:1:2:3:4:5:6'), clientKey('2001:db8:1:2::9'));
    assert.notEqual(clientKey('2001:db8:1:2::9'), clientKey('2001:db8:1:3::9'));
    assert.equal(clientKey('::ffff:192.0.2.1'), '192.0.2.1');
    assert.equal(clientKey('192.0.2.1'), '192.0.2.1');
  });

  it('refuses a short password for a new notebook but still opens an old one', async () => {
    const ip = '198.51.100.11';
    const refused = await auth('short', ip);
    assert.equal(refused.status, 401);
    assert.match(refused.json.message, /at least 8 characters/);
    const { hashPassword } = await import('../src/auth.js');
    await app.orm.User.create({ password_hash: hashPassword('short') });
    const opened = await auth('short', ip);
    assert.equal(opened.status, 200);
    assert.equal(opened.json.isNew, false);
  });

  it('says when a password opened a new, empty notebook', async () => {
    const ip = '198.51.100.12';
    assert.equal((await auth('never seen before', ip)).json.isNew, true);
    assert.equal((await auth('never seen before', ip)).json.isNew, false);
  });
});

describe('request limits', () => {
  it('answers broken JSON and oversized bodies with a 4xx', async () => {
    assert.equal((await app.call('POST', '/api/notes', '{broken')).status, 400);
    const huge = await app.call('POST', '/api/notes', { title: 'T', content: 'x'.repeat(1.1e6) });
    assert.equal(huge.status, 413);
  });

  it('survives a repeated or enormous search query', async () => {
    assert.equal((await app.call('GET', '/api/notes?q=a&q=b')).status, 200);
    assert.equal((await app.call('GET', `/api/notes?q=${'a'.repeat(5000)}`)).status, 200);
  });

  it('caps new titles, and leaves an over-long one from before editable', async () => {
    const long = 't'.repeat(600);
    assert.equal((await app.call('POST', '/api/notes', { title: long, content: '' })).status, 400);
    const id = await newNote('body');
    assert.equal(
      (await app.call('PUT', `/api/notes/${id}`, { title: long, content: 'b' })).status,
      400,
    );
    await app.orm.NoteModel.update({ title: long }, { where: { id } });
    const kept = await app.call('PUT', `/api/notes/${id}`, { title: long, content: 'edited' });
    assert.equal(kept.status, 200);
  });

  it('stops a notebook from growing without end, but always allows trimming it', async () => {
    const { NOTEBOOK_MAX_CHARS } = await import('../src/notes.js');
    const { userId } = (await app.call('GET', '/api/auth')).json;
    const id = await newNote('start');
    const filler = 'x'.repeat(900_000);
    const rows = Array.from({ length: Math.ceil(NOTEBOOK_MAX_CHARS / filler.length) }, () => ({
      title: 'filler',
      content: filler,
      user_id: userId as number,
    }));
    await app.orm.NoteModel.bulkCreate(rows);
    const refused = await app.call('POST', '/api/notes', { title: 'one more', content: 'x' });
    assert.equal(refused.status, 413);
    assert.match(refused.json.message, /full/);
    const grown = await app.call('PUT', `/api/notes/${id}`, {
      title: 'T',
      content: 'start and more',
    });
    assert.equal(grown.status, 413);
    const trimmed = await app.call('PUT', `/api/notes/${id}`, { title: 'T', content: 'st' });
    assert.equal(trimmed.status, 200);
    await app.orm.NoteModel.destroy({ where: { title: 'filler' } });
  });

  it('gives other origins no access by default and never lets answers be cached', async () => {
    const res = await app.call('GET', '/api/notes', undefined, {
      headers: { origin: 'https://example.org' },
    });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('AI remix limits', () => {
  it('refuses unknown personas, empty notes and very long notes without calling the AI', async () => {
    const { REMIX_MAX_CHARS } = await import('../src/constants.js');
    const before = prompts;
    const remix = async (content: string, persona = 'zen') =>
      (await app.call('POST', `/api/notes/${await newNote(content)}/remix`, { persona })).status;
    assert.equal(await remix('fine', 'nobody'), 400);
    assert.equal(await remix('  \n'), 400);
    assert.equal(await remix('x'.repeat(REMIX_MAX_CHARS + 1)), 413);
    assert.equal(prompts, before);
  });

  it("never passes on the provider's error text, and gives the remix back", async () => {
    reply = () => ({
      status: 401,
      body: {
        error: { message: 'Incorrect API key provided: sk-te****nly', code: 'invalid_api_key' },
      },
    });
    const id = await newNote('keep me');
    const before = prompts;
    const res = await quietly(() =>
      app.call('POST', `/api/notes/${id}/remix`, { persona: 'zen' }, { ip: '203.0.113.40' }),
    );
    assert.equal(res.status, 500);
    assert.deepEqual(res.json, { error: 'Remix failed' });
    assert.equal(res.headers.get('x-ratelimit-remaining'), '25');
    assert.equal(prompts - before, 1, 'a bad key is not retried on every model');
    const health = await quietly(() => app.call('GET', '/api/ai/health'));
    assert.equal(health.status, 500);
    assert.doesNotMatch(JSON.stringify(health.json), /sk-|key/);
  });

  it('never saves an answer that was cut off', async () => {
    reply = () => answer('only the first hal', 'length');
    const id = await newNote('the whole note');
    const res = await quietly(() => app.call('POST', `/api/notes/${id}/remix`, { persona: 'zen' }));
    assert.equal(res.status, 500);
    assert.equal((await app.call('GET', `/api/notes/${id}`)).json.content, 'the whole note');
  });

  it('remixes a normal note and keeps the original', async () => {
    reply = () => answer('---\nBreathe. The note.\n---');
    const id = await newNote('The note.');
    const res = await app.call('POST', `/api/notes/${id}/remix`, { persona: 'zen' });
    assert.equal(res.status, 200);
    assert.equal(res.json.content, 'Breathe. The note.');
    assert.equal(res.json.originalContent, 'The note.');
  });
});

describe('the ready-made notebook', () => {
  it('is only made for a PASSWORD somebody chose', async () => {
    const { seedDefaultNotebook } = app.orm;
    const users = await app.orm.User.count();
    await seedDefaultNotebook(undefined);
    await seedDefaultNotebook('changeme');
    assert.equal(await app.orm.User.count(), users);
  });
});
