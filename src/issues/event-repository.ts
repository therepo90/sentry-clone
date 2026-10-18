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
