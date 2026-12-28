import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { BulkResult, ProjectPageData } from '../dashboard/dashboard.models.ts';
import { Fingerprinter } from '../issues/fingerprinter.ts';
import type { EventDoc, IssueDoc, ReportedEvent } from '../issues/issues.models.ts';
import type { ProjectView } from '../projects/projects.models.ts';
import { ConfigLoader } from '../config/config-loader.ts';
import { TestApp } from '../testing/test-app.ts';

const NOW = Date.now();

describe('issues of many applications', () => {
  const app = new TestApp();
  let panda: ProjectView;

  const get = async (path: string): Promise<ProjectPageData> => (await app.get(`/app/api${path}`, TestApp.basic())).json() as Promise<ProjectPageData>;
  const bulk = (body: unknown): Promise<Response> => app.post('/app/api/issues/bulk', body, TestApp.basic());
  const idsOf = (page: ProjectPageData): string[] => page.rows.map((r) => r.issue.issueId).sort();

  const store = (issueId: string, projectSlug: string, name: string | undefined, events = 1): void => {
    const issue = { _id: `issue:${issueId}`, type: 'issue', issueId, projectSlug, app: name, title: `Error: ${issueId}`, culprit: '', level: 'error', fingerprint: [], firstEventId: '', createdAt: new Date(NOW).toISOString(), notification: { status: 'sent' }, status: 'unresolved' };
    app.couch.docs.set(issue._id, issue as unknown as IssueDoc);
    for (let i = 0; i < events; i++) {
      const event = { _id: `event:${issueId}-${i}`, type: 'event', projectSlug, issueId, app: name, receivedAt: new Date(NOW - i).toISOString(), receivedAtMs: NOW - i, tags: {} };
      app.couch.docs.set(event._id, event as unknown as EventDoc);
    }
  };

  before(async () => {
    await app.start();
    panda = await app.createProject('panda');
    await app.createProject('teide');
  });
  after(() => app.stop());
  beforeEach(() => {
    for (const id of [...app.couch.docs.keys()]) if (/^(issue|event):/.test(id)) app.couch.docs.delete(id);
    store('p1', 'panda', 'parser', 3);
    store('p2', 'panda', 'scanner');
    store('p3', 'panda', undefined);
    store('t1', 'teide', 'camino');
  });

  describe('POST /api/projects/:slug/events', () => {
    const report = (body: object): Promise<Response> => app.post('/api/projects/panda/events', body, { 'x-project-key': panda.key });

    it('refuses an event that does not name its application', async () => {
      const res = await report({ message: 'x' });

      assert.equal(res.status, 400);
      const { details } = (await res.json()) as { details: { path: string; message: string }[] };
      assert.equal(details[0]?.path, 'app');
      assert.match(details[0]?.message ?? '', /name of the application/);
    });

    it('takes an event with the name', async () => {
      assert.equal((await report({ app: 'parser', message: 'x' })).status, 202);
    });
  });

  it('makes separate issues of the same error of two applications, and keeps the ids of nameless ones', () => {
    const fingerprinter = new Fingerprinter(new ConfigLoader({ API_SECRET: TestApp.SECRET, DASHBOARD_PASSWORD: TestApp.PASSWORD }).load());
    const idFor = (name?: string) => fingerprinter.compute('panda', { app: name, exception: null, message: 'boom', fingerprint: [] } as unknown as ReportedEvent).issueId;

    assert.notEqual(idFor('parser'), idFor('scanner'));
    assert.equal(idFor('parser'), idFor('parser'));
    assert.notEqual(idFor(), idFor('parser'));
  });

  describe('lists', () => {
    it('shows the applications of a project and filters by one', async () => {
      const page = await get('/projects/panda/issues');
      assert.deepEqual(page.appCounts, [{ app: 'parser', count: 1 }, { app: 'scanner', count: 1 }]);
      assert.deepEqual(idsOf(page), ['p1', 'p2', 'p3']);

      assert.deepEqual(idsOf(await get('/projects/panda/issues?app=parser')), ['p1']);
    });

    it('shows the issues of every project', async () => {
      const page = await get('/issues');

      assert.equal(page.project, null);
      assert.deepEqual(idsOf(page), ['p1', 'p2', 'p3', 't1']);
      assert.deepEqual([...page.matchingIds].sort(), ['p1', 'p2', 'p3', 't1']);
    });
  });

  describe('POST /app/api/issues/bulk', () => {
    it('resolves and reopens many issues', async () => {
      assert.deepEqual((await (await bulk({ action: 'resolve', issueIds: ['p1', 't1', 'gone'] })).json()) as BulkResult, { done: 2 });
      assert.deepEqual(idsOf(await get('/issues')), ['p2', 'p3']);

      await bulk({ action: 'reopen', issueIds: ['t1'] });
      assert.deepEqual(idsOf(await get('/issues')), ['p2', 'p3', 't1']);
    });

    it('deletes issues with their events, and only them', async () => {
      assert.deepEqual((await (await bulk({ action: 'delete', issueIds: ['p1'] })).json()) as BulkResult, { done: 1 });

      assert.deepEqual([...app.couch.docs.keys()].filter((id) => id.includes('p1')), []);
      assert.deepEqual(idsOf(await get('/issues?status=all')), ['p2', 'p3', 't1']);
    });

    it('refuses a wrong request and strangers', async () => {
      for (const body of [{ action: 'burn', issueIds: ['p1'] }, { action: 'delete', issueIds: [] }, { action: 'delete' }]) assert.equal((await bulk(body)).status, 400);
      assert.equal((await app.post('/app/api/issues/bulk', { action: 'delete', issueIds: ['p1'] })).status, 401);
    });
  });
});
