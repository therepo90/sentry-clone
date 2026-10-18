import type { DesignDoc } from './couch.models.ts';

/**
 * The CouchDB views of the app. Counts and first/last seen are computed by CouchDB from the event
 * documents (`_stats` over receivedAtMs), so an event stored twice cannot be counted twice and
 * repeated events never write to the (shared) issue document.
 */
export class SentryDesign {
  public static readonly NAME = 'sentry';
  /** key [projectSlug, issueId] -> _stats of receivedAtMs (count, min = first seen, max = last seen). */
  public static readonly ISSUE_STATS = 'issue_stats';
  /** key projectSlug -> number of issues. */
  public static readonly ISSUE_COUNTS = 'issue_counts';
  /** key [issueId, receivedAtMs] -> null; newest events of an issue with descending=true. */
  public static readonly EVENTS_BY_ISSUE = 'events_by_issue';

  public static doc(): DesignDoc {
    return {
      _id: `_design/${SentryDesign.NAME}`,
      language: 'javascript',
      views: {
        [SentryDesign.ISSUE_STATS]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.projectSlug, doc.issueId], doc.receivedAtMs); } }",
          reduce: '_stats',
        },
        [SentryDesign.ISSUE_COUNTS]: {
          map: "function (doc) { if (doc.type === 'issue') { emit(doc.projectSlug, null); } }",
          reduce: '_count',
        },
        [SentryDesign.EVENTS_BY_ISSUE]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.issueId, doc.receivedAtMs], null); } }",
        },
      },
    };
  }
}
