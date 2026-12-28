import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { CouchDoc } from '../storage/couch.models.ts';
import { TestApp } from '../testing/test-app.ts';

const issue = (slug: string, id: string, status = 'unresolved') => ({ _id: `issue:${id}`, type: 'issue', issueId: id, projectSlug: slug, status }) as CouchDoc;
const event = (slug: string, issueId: string, id: string) => ({ _id: `event:${id}`, type: 'event', issueId, projectSlug: slug }) as CouchDoc;

describe('ProjectService.delete', () => {
  let app: TestApp;
  const report = (slug: string, key: string) => app.post(`/api/projects/${slug}/events`, { app: 'test', message: 'boom' }, { 'x-project-key': key });

  beforeEach(async () => {
    app = await new TestApp().start();
  });
  afterEach(() => app.stop());

  it('deletes the project with its issues and events and leaves the others', async () => {
    const { key } = await app.createProject('example');
    await app.createProject('shop');
    const others = [issue('shop', 's1'), event('shop', 's1', 'se1')];
    const own = [issue('example', 'e1', 'resolved'), issue('example', 'without-events'), ...Array.from({ length: 1201 }, (_, i) => event('example', 'e1', `ee${i}`))];
    for (const doc of [...own, ...others]) await app.couch.create(doc);

    const res = await app.delete('/api/projects/example', TestApp.bearer());

    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { slug: 'example', issues: 2, events: 1201 });
    assert.deepEqual([...app.couch.docs.keys()].sort(), ['event:se1', 'issue:s1', 'project:shop']);
    assert.equal((await report('example', key)).status, 401);
  });

  it('answers 404 for an unknown project and 401 without a login', async () => {
    assert.equal((await app.delete('/api/projects/ghost', TestApp.bearer())).status, 404);
    await app.createProject('example');
    assert.equal((await app.delete('/app/api/projects/example')).status, 401);
    assert.ok(app.couch.docs.has('project:example'));
  });

  it('keeps the project working when deleting fails, so it can be deleted again', async () => {
    const { key } = await app.createProject('example');
    await app.couch.create(event('example', 'e1', 'ee1'));
    const deleteMany = app.couch.deleteMany.bind(app.couch);
    app.couch.deleteMany = async (ids) => {
      if (ids[0]?.startsWith('event:')) throw new Error('timeout');
      return deleteMany(ids);
    };

    assert.equal((await app.delete('/api/projects/example', TestApp.bearer())).status, 500);
    assert.equal((await report('example', key)).status, 202);

    app.couch.deleteMany = deleteMany;
    assert.equal((await app.delete('/api/projects/example', TestApp.bearer())).status, 200);
    assert.equal(app.couch.docs.size, 0);
  });

  it('lets a project with the same slug be created again, with a new key', async () => {
    const old = await app.createProject('example');
    await app.delete('/api/projects/example', TestApp.bearer());
    const again = await app.createProject('example');

    assert.equal((await report('example', old.key)).status, 401);
    assert.equal((await report('example', again.key)).status, 202);
  });
});
