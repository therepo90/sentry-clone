import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { CouchClient } from '../storage/couch-client.ts';
import type { CouchDoc } from '../storage/couch.models.ts';
import { FakeCouchClient } from '../testing/fake-couch-client.ts';
import { IssueRepository } from './issue-repository.ts';
import type { IssueDoc } from './issues.models.ts';

const SLUG = 'shop';
const ISSUE_ID = 'i1';
const LONG_AGO = Date.parse('2026-01-01T00:00:00.000Z');

describe('IssueRepository', () => {
  let couch: FakeCouchClient;
  let issues: IssueRepository;

  const receiveEvent = (id: string, receivedAtMs: number): void => {
    couch.docs.set(`event:${id}`, { _id: `event:${id}`, type: 'event', projectSlug: SLUG, issueId: ISSUE_ID, receivedAtMs } as CouchDoc);
  };
  const stored = async (): Promise<IssueDoc> => (await issues.get(ISSUE_ID)) as IssueDoc;
  const counts = async (): Promise<(number | undefined)[]> => [
    (await issues.stats(await stored()))?.count,
    (await issues.listForProject(SLUG))[0]?.stats.count,
  ];

  beforeEach(() => {
    couch = new FakeCouchClient();
    issues = new IssueRepository(couch as unknown as CouchClient);
    const id = IssueRepository.docId(ISSUE_ID);
    couch.docs.set(id, { _id: id, type: 'issue', issueId: ISSUE_ID, projectSlug: SLUG, notification: { status: 'sent' }, status: 'unresolved' } as unknown as CouchDoc);
    receiveEvent('a', LONG_AGO);
    receiveEvent('b', LONG_AGO + 1000);
  });

  it('counts all events of an issue that was never resolved', async () => {
    assert.deepEqual(await counts(), [2, 2]);
  });

  it('counts from zero when the issue is resolved and keeps when it was first seen', async () => {
    await issues.setStatus(ISSUE_ID, 'resolved');

    assert.deepEqual(await counts(), [0, 0]);
    assert.equal((await issues.stats(await stored()))?.firstSeen, new Date(LONG_AGO).toISOString());
  });

  it('counts only the new events when the issue comes back', async () => {
    await issues.setStatus(ISSUE_ID, 'resolved');
    const later = Date.now() + 1000;
    receiveEvent('c', later);
    await issues.reopenIfResolvedBefore(ISSUE_ID, new Date(later).toISOString());

    assert.deepEqual(await counts(), [1, 1]);
  });

  it('counts the old events again when the issue is reopened by hand', async () => {
    await issues.setStatus(ISSUE_ID, 'resolved');
    await issues.setStatus(ISSUE_ID, 'unresolved');

    assert.deepEqual(await counts(), [2, 2]);
  });

  it('counts from zero in issues resolved before the counter was reset', async () => {
    const doc = await stored();
    couch.docs.set(doc._id, { ...doc, status: 'resolved', resolvedAt: new Date(LONG_AGO + 5000).toISOString() } as CouchDoc);

    assert.deepEqual(await counts(), [0, 0]);
  });
});
