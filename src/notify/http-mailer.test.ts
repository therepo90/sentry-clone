import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { HttpMailer } from './http-mailer.ts';

const MESSAGE = { to: 'dev@example.com', subject: 'S', text: 'T', html: 'H' };

async function sentBody(sender: string): Promise<unknown> {
  let body = '';
  const server = createServer((req, res) => {
    req.on('data', (chunk) => (body += chunk)).on('end', () => res.writeHead(201).end());
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await new HttpMailer({ url, password: 'test', bodyFormat: 'html', sender }, 2000).send(MESSAGE);
    return JSON.parse(body);
  } finally {
    server.close();
  }
}

describe('HttpMailer', () => {
  it('names the account to send from', async () => {
    assert.deepEqual(await sentBody('internal'), { to: 'dev@example.com', subject: 'S', body: 'H', pw: 'test', sender: 'internal' });
  });

  it('leaves the sender out when it is empty', async () => {
    assert.deepEqual(await sentBody(''), { to: 'dev@example.com', subject: 'S', body: 'H', pw: 'test' });
  });
});
