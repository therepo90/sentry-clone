import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parseEnv } from 'node:util';
import { ConfigError, ConfigLoader } from './config-loader.ts';

const load = (env: Record<string, string>) => new ConfigLoader(env).load();
const rejects = (env: Record<string, string>, path: string) =>
  assert.throws(
    () => load(env),
    (err: unknown) => err instanceof ConfigError && err.issues.some((i) => i.path === path),
  );
const example = parseEnv(readFileSync('.env.example', 'utf8')) as Record<string, string>;
const sample = example.API_SECRET ?? '';
const OWN = 'my-own-random-secret-123';

describe('ConfigLoader', () => {
  it('accepts .env.example as it is, with the login on', () => {
    assert.equal(load(example).dashboard.loginRequired, true);
  });

  it('requires a login by default', () => {
    assert.equal(load({ API_SECRET: OWN }).dashboard.loginRequired, true);
  });

  it('rejects the example API_SECRET when PUBLIC_URL is not this machine', () => {
    rejects({ API_SECRET: sample, PUBLIC_URL: 'https://errors.example.com' }, 'API_SECRET');
    rejects({ API_SECRET: sample, PUBLIC_URL: 'http://192.168.1.10:3000' }, 'API_SECRET');
  });

  it('accepts the example API_SECRET on localhost, but listens only there', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      assert.equal(load({ API_SECRET: sample, PUBLIC_URL: `http://${host}:3000` }).api.listenHost, '127.0.0.1');
    }
  });

  it('listens on every interface with an own API_SECRET', () => {
    assert.equal(load({ API_SECRET: OWN }).api.listenHost, '');
  });

  it('lets LISTEN_HOST decide (the container in docker compose)', () => {
    assert.equal(load({ API_SECRET: sample, LISTEN_HOST: '0.0.0.0' }).api.listenHost, '0.0.0.0');
  });

  it('rejects placeholders copied from caprover.env.example', () => {
    rejects({ API_SECRET: '<openssl rand -hex 32>' }, 'API_SECRET');
    rejects({ API_SECRET: OWN, DASHBOARD_PASSWORD: '<min. 8 characters>' }, 'DASHBOARD_PASSWORD');
  });
});
