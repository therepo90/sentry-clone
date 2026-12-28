import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { CreateOutcome } from '../storage/couch.models.ts';
import { LightyDesign } from '../storage/lighty-design.ts';
import type { EventDoc } from './issues.models.ts';

/** Events in CouchDB (`event:<eventId>`). */
@injectable()
export class EventRepository {
  public static readonly PREFIX = 'event:';
  private static readonly DELETE_BATCH = 500;

  public constructor(@inject(TYPES.CouchClient) private readonly couch: CouchClient) {}

  public static docId(eventId: string): string {
    return `${EventRepository.PREFIX}${eventId}`;
  }

  /** Create-only: an event delivered or processed twice is stored once. */
  public async create(doc: EventDoc): Promise<CreateOutcome> {
    return this.couch.create(doc);
  }

  public async get(eventId: string): Promise<EventDoc | null> {
    const doc = await this.couch.get<EventDoc>(EventRepository.docId(eventId));
    return doc && doc.type === 'event' ? doc : null;
  }

  /** Delete every event of a project, in batches. A failed call can be repeated: it goes on with what is left. */
  public async deleteForProject(projectSlug: string): Promise<number> {
    let deleted = 0;
    for (;;) {
      const res = await this.couch.view<[string, string], number>(LightyDesign.NAME, LightyDesign.ISSUE_STATS, {
        startkey: [projectSlug],
        endkey: [projectSlug, {}],
        reduce: false,
        limit: EventRepository.DELETE_BATCH,
      });
      if (res.rows.length === 0) return deleted;
      const count = await this.couch.deleteMany(res.rows.flatMap((row) => (row.id ? [row.id] : [])));
      if (count === 0) throw new Error(`events of project ${projectSlug} cannot be deleted`);
      deleted += count;
    }
  }

  /** Delete every event of an issue, in batches. A failed call can be repeated: it goes on with what is left. */
  public async deleteForIssue(issueId: string): Promise<number> {
    let deleted = 0;
    for (;;) {
      const res = await this.couch.view<[string, number], null>(LightyDesign.NAME, LightyDesign.EVENTS_BY_ISSUE, {
        startkey: [issueId],
        endkey: [issueId, {}],
        limit: EventRepository.DELETE_BATCH,
      });
      if (res.rows.length === 0) return deleted;
      const count = await this.couch.deleteMany(res.rows.flatMap((row) => (row.id ? [row.id] : [])));
      if (count === 0) throw new Error(`events of issue ${issueId} cannot be deleted`);
      deleted += count;
    }
  }

  public async latestForIssue(issueId: string, limit: number): Promise<EventDoc[]> {
    const res = await this.couch.view<[string, number], null, EventDoc>(LightyDesign.NAME, LightyDesign.EVENTS_BY_ISSUE, {
      // descending: start at the high end
      startkey: [issueId, {}],
      endkey: [issueId],
      descending: true,
      limit,
      include_docs: true,
    });
    return res.rows.flatMap((row) => (row.doc ? [row.doc] : []));
  }
}
