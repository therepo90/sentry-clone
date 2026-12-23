import 'reflect-metadata';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { ConfigLoader } from '../config/config-loader.ts';
import { Logger } from '../logging/logger.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import { FakeCouchClient } from '../testing/fake-couch-client.ts';
import { ProjectKeyVerifier } from './project-key-verifier.ts';
import { ProjectRepository } from './project-repository.ts';

describe('ProjectKeyVerifier', () => {
  let couch: FakeCouchClient;
  let projects: ProjectRepository;
  const verifier = (env: Record<string, string> = {}) =>
    new ProjectKeyVerifier(new ConfigLoader({ API_SECRET: 'a-test-secret-that-is-long-enough', ...env }).load(), projects, new Logger('error', {}));

  beforeEach(() => {
    couch = new FakeCouchClient();
    projects = new ProjectRepository(couch as unknown as CouchClient);
  });

  it('asks CouchDB once for a repeated unknown project', async () => {
    const keys = verifier();
    for (let i = 0; i < 3; i++) assert.equal(await keys.verify('ghost', 'k'), false);
    assert.equal(couch.reads, 1);
  });

  it('keeps at most UNKNOWN_PROJECT_CACHE_MAX unknown projects', async () => {
    const keys = verifier({ UNKNOWN_PROJECT_CACHE_MAX: '2' });
    for (const slug of ['a1', 'b1', 'c1']) await keys.verify(slug, 'k');
    await keys.verify('c1', 'k');
    assert.equal(couch.reads, 3);
    await keys.verify('a1', 'k');
    assert.equal(couch.reads, 4);
  });

  it('never drops a known project because of unknown ones', async () => {
    const keys = verifier({ UNKNOWN_PROJECT_CACHE_MAX: '1' });
    const project = await projects.create({ slug: 'shop', name: 'Shop' });
    await keys.verify('shop', project!.key);
    for (const slug of ['a1', 'b1', 'c1']) await keys.verify(slug, 'k');
    couch.down = true;
    assert.equal(await keys.verify('shop', project!.key), true);
  });

  it('accepts a project created after it was asked for', async () => {
    const keys = verifier();
    await keys.verify('shop', 'k');
    const project = await projects.create({ slug: 'shop', name: 'Shop' });
    keys.remember(project!);
    assert.equal(await keys.verify('shop', project!.key), true);
  });

  it('uses the last known key while CouchDB is down', async () => {
    const keys = verifier({ PROJECT_CACHE_SEC: '0' });
    const project = await projects.create({ slug: 'shop', name: 'Shop' });
    await keys.verify('shop', project!.key);
    couch.down = true;
    assert.equal(await keys.verify('shop', project!.key), true);
  });

  it('throws for a project unknown earlier while CouchDB is down, so the client retries instead of dropping events', async () => {
    const keys = verifier({ PROJECT_CACHE_SEC: '0' });
    await keys.verify('shop', 'k');
    couch.down = true;
    await assert.rejects(keys.verify('shop', 'k'));
  });
});
