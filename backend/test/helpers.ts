import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

// orm.ts reads DB_PATH at import time, so this points it at a scratch file first. Each test file
// runs in its own process and gets its own database.
export const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-test-'));
process.env.DB_PATH = path.join(dir, 'notes.db');
process.env.PASSWORD = 'test-default';
process.env.TRUST_PROXY = '1';
process.env.NODE_ENV = 'test';
delete process.env.OPENAI_API_KEY;

export const PASSWORD = 'a long test password';

type CallOptions = { password?: string; ip?: string; headers?: Record<string, string> };

export const startApp = async () => {
  const orm = await import('../src/orm.js');
  const { app } = await import('../src/app.js');
  await orm.initDb();
  const server: Server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const call = async (method: string, url: string, body?: unknown, options: CallOptions = {}) => {
    const { password = PASSWORD, ip = '203.0.113.1', headers } = options;
    const res = await fetch(base + url, {
      method,
      headers: {
        'x-password': password,
        'x-forwarded-for': ip,
        'content-type': 'application/json',
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
  };

  const stop = async () => {
    server.close();
    await orm.sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { orm, base, call, stop };
};

export const quietly = async <T>(fn: () => Promise<T>): Promise<T> => {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
};
