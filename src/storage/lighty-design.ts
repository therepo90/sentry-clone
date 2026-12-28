import type { DesignDoc } from './couch.models.ts';

/**
 * The CouchDB views of the app. Counts and first/last seen are computed by CouchDB from the event
 * documents (`_stats` over receivedAtMs), so an event stored twice cannot be counted twice and
 * repeated events never write to the (shared) issue document.
 */
export class LightyDesign {
  public static readonly NAME = 'lighty';
  /** key [projectSlug, issueId, receivedAtMs] -> _stats of receivedAtMs (count, min = first seen, max = last seen); use group_level 2. */
  public static readonly ISSUE_STATS = 'issue_stats';
  /** key projectSlug -> number of unresolved issues. */
  public static readonly ISSUE_COUNTS = 'issue_counts';
  /** key [projectSlug, issueId, utcDay] -> events that day (utcDay = days since 1970-01-01, UTC). */
  public static readonly ISSUE_DAYS = 'issue_days';
  /** key [projectSlug, utcDay] -> events that day. */
  public static readonly PROJECT_DAYS = 'project_days';
  /** key [issueId, receivedAtMs] -> null; newest events of an issue with descending=true. */
  public static readonly EVENTS_BY_ISSUE = 'events_by_issue';

  public static doc(): DesignDoc {
    return {
      _id: `_design/${LightyDesign.NAME}`,
      language: 'javascript',
      views: {
        [LightyDesign.ISSUE_STATS]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.projectSlug, doc.issueId, doc.receivedAtMs], doc.receivedAtMs); } }",
          reduce: '_stats',
        },
        [LightyDesign.ISSUE_COUNTS]: {
          map: "function (doc) { if (doc.type === 'issue' && doc.status !== 'resolved') { emit(doc.projectSlug, null); } }",
          reduce: '_count',
        },
        [LightyDesign.ISSUE_DAYS]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.projectSlug, doc.issueId, Math.floor(doc.receivedAtMs / 86400000)], null); } }",
          reduce: '_count',
        },
        [LightyDesign.PROJECT_DAYS]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.projectSlug, Math.floor(doc.receivedAtMs / 86400000)], null); } }",
          reduce: '_count',
        },
        [LightyDesign.EVENTS_BY_ISSUE]: {
          map: "function (doc) { if (doc.type === 'event') { emit([doc.issueId, doc.receivedAtMs], null); } }",
        },
      },
    };
  }
}
