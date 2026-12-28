import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { TestApp } from '../testing/test-app.ts';

const FAST_LOGIN = { LOGIN_FAILED_DELAY_MS: '0' };

describe('ApiServer', () => {
  let app: TestApp;
  const start = async (env: Record<string, string> = {}) => (app = await new TestApp({ ...FAST_LOGIN, ...env }).start());
  afterEach(() => app.stop());

  describe('login', () => {
    it('is required by default', async () => {
      await start();
      assert.equal((await app.get('/app/api/session')).status, 401);
    });

    it('can be switched off with APP_LOGIN=false', async () => {
      await start({ APP_LOGIN: 'false' });
      assert.equal((await app.get('/app/api/settings/mail')).status, 200);
    });

    it('opens the app with the session cookie', async () => {
      await start();
      const res = await app.login();
      const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
      assert.equal(res.status, 204);
      assert.equal((await app.get('/app/api/settings/mail', { cookie })).status, 200);
    });

    it('is blocked after too many wrong passwords, also for the right one', async () => {
      await start({ LOGIN_MAX_FAILURES: '3' });
      for (let i = 0; i < 3; i++) assert.equal((await app.login('wrong')).status, 401);
      const blocked = await app.login();
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    });

    it('counts wrong passwords sent as Basic auth together with the login form', async () => {
      await start({ LOGIN_MAX_FAILURES: '2' });
      assert.equal((await app.get('/app/api/overview', TestApp.basic('wrong'))).status, 401);
      assert.equal((await app.login('wrong')).status, 401);
      assert.equal((await app.get('/app/api/settings/mail', TestApp.basic())).status, 429);
    });

    it('counts wrong secrets of the admin API', async () => {
      await start({ LOGIN_MAX_FAILURES: '2' });
      for (let i = 0; i < 2; i++) assert.equal((await app.get('/api/projects', TestApp.bearer('wrong'))).status, 401);
      assert.equal((await app.get('/api/projects', TestApp.bearer())).status, 429);
    });

    it('does not count successful logins or requests without credentials', async () => {
      await start({ LOGIN_MAX_FAILURES: '2' });
      for (let i = 0; i < 4; i++) {
        assert.equal((await app.login()).status, 204);
        assert.equal((await app.get('/app/api/session')).status, 401);
      }
    });

    it('ignores X-Forwarded-For unless a proxy is configured, so the limit cannot be dodged', async () => {
      await start({ LOGIN_MAX_FAILURES: '2' });
      for (let i = 0; i < 2; i++) await app.login('wrong', { 'x-forwarded-for': `10.0.0.${i}` });
      assert.equal((await app.login('wrong', { 'x-forwarded-for': '10.0.0.9' })).status, 429);
    });

    it('counts per visitor behind a proxy when TRUST_PROXY_HOPS is set', async () => {
      await start({ LOGIN_MAX_FAILURES: '1', TRUST_PROXY_HOPS: '1' });
      assert.equal((await app.login('wrong', { 'x-forwarded-for': '10.0.0.1' })).status, 401);
      assert.equal((await app.login('wrong', { 'x-forwarded-for': '10.0.0.1' })).status, 429);
      assert.equal((await app.login('wrong', { 'x-forwarded-for': '10.0.0.2' })).status, 401);
    });
  });

  describe('ingest limit', () => {
    it('answers 429 with CORS headers above INGEST_MAX_REQUESTS_PER_MIN', async () => {
      await start({ INGEST_MAX_REQUESTS_PER_MIN: '2' });
      const { key } = await app.createProject('shop');
      const report = () => app.post('/api/projects/shop/events', { app: 'test', message: 'x' }, { 'x-project-key': key });
      assert.equal((await report()).status, 202);
      assert.equal((await report()).status, 202);
      const limited = await report();
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get('access-control-allow-origin'), '*');
      assert.equal(app.queue.sent.length, 2);
    });

    it('is off with 0', async () => {
      await start({ INGEST_MAX_REQUESTS_PER_MIN: '0' });
      const { key } = await app.createProject('shop');
      for (let i = 0; i < 5; i++) {
        assert.equal((await app.post('/api/projects/shop/events', { app: 'test', message: 'x' }, { 'x-project-key': key })).status, 202);
      }
    });
  });

  describe('/metrics', () => {
    it('is closed without credentials', async () => {
      await start();
      assert.equal((await app.get('/metrics')).status, 401);
    });

    it('opens with API_SECRET, Basic auth or the session cookie', async () => {
      await start();
      const cookie = (await app.login()).headers.get('set-cookie')?.split(';')[0] ?? '';
      for (const headers of [TestApp.bearer(), TestApp.basic(), { cookie }]) assert.equal((await app.get('/metrics', headers)).status, 200);
    });

    it('leaves /health open', async () => {
      await start();
      assert.equal((await app.get('/health')).status, 200);
    });
  });

  describe('security headers', () => {
    it('are sent with every answer', async () => {
      await start();
      const { headers } = await app.get('/health');
      assert.match(headers.get('content-security-policy') ?? '', /script-src 'self'(;|$)/);
      assert.match(headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
      assert.equal(headers.get('x-content-type-options'), 'nosniff');
      assert.ok(headers.get('referrer-policy'));
    });

    it('include HSTS only when PUBLIC_URL is https', async () => {
      await start();
      assert.equal((await app.get('/health')).headers.get('strict-transport-security'), null);
      await app.stop();
      await start({ PUBLIC_URL: 'https://errors.example.com' });
      assert.ok((await app.get('/health')).headers.get('strict-transport-security'));
    });
  });
});
