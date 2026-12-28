import type { EventDoc, EventLevel, IssueNotification, IssueStats, IssueStatus, ProjectTotals } from '../issues/issues.models.ts';
import type { ProjectView } from '../projects/projects.models.ts';

/*
 * JSON the app (web/, Svelte) reads from /app/api/*. Dates are ISO strings. web/src/lib/api.models.ts mirrors
 * these types - change both together.
 */

export const ISSUE_SORTS = ['last', 'first', 'events'] as const;

export type IssueSort = (typeof ISSUE_SORTS)[number];

export const ISSUE_STATUS_FILTERS = ['unresolved', 'resolved', 'all'] as const;

export type IssueStatusFilter = (typeof ISSUE_STATUS_FILTERS)[number];

/** A project in the sidebar. */
export interface NavProject {
  slug: string;
  name: string;
  /** Unresolved issues. */
  issues: number;
}

/** GET /app/api/session - sidebar, links and chart range. */
export interface SessionData {
  /** APP_LOGIN: false = no login, the app hides "Log out". */
  loginRequired: boolean;
  /** Who is logged in (DASHBOARD_USER); empty without login. */
  user: string;
  generatedAt: string;
  refreshSec: number;
  couchUrl: string;
  mailUiUrl: string;
  publicUrl: string;
  nav: NavProject[];
  /** Number of days in the event charts and the UTC day number (days since 1970-01-01) of the first one. */
  chartDays: number;
  firstDay: number;
}

export interface StackFrame {
  fn: string;
  file: string;
  line: number | null;
  column: number | null;
  /** false for node_modules, node internals, site-packages... */
  inApp: boolean;
  /** Source line (Python prints it). */
  code: string;
  raw: string;
}

export interface ProjectCard {
  project: ProjectView;
  totals: ProjectTotals;
  daily: number[];
}

/** GET /app/api/overview */
export interface OverviewData {
  projects: ProjectCard[];
}

export interface IssueQuery {
  q: string;
  /** Name of the application, empty = every one. */
  app: string;
  level: EventLevel | '';
  status: IssueStatusFilter;
  sort: IssueSort;
  page: number;
}

/** An issue as sent to the app (without CouchDB fields). */
export interface IssueView {
  issueId: string;
  projectSlug: string;
  /** The application that reported it; empty for issues from before events had to name it. */
  app: string;
  title: string;
  culprit: string;
  level: EventLevel;
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: IssueNotification;
  status: IssueStatus;
  resolvedAt: string | null;
  regressions: number;
}

/** An event as sent to the app (without CouchDB fields). */
export type EventView = Omit<EventDoc, '_id' | '_rev' | 'type' | 'receivedAtMs'>;

export interface IssueRow {
  issue: IssueView;
  stats: IssueStats;
  daily: number[];
}

/** GET /app/api/projects/:slug/issues and /app/api/issues (every project), ?q=&app=&level=&status=&sort=&page= */
export interface ProjectPageData {
  /** Null in the list of every project. */
  project: ProjectView | null;
  rows: IssueRow[];
  /** All issues of the project (any status) / issues matching the filters. */
  total: number;
  matching: number;
  page: number;
  pages: number;
  query: IssueQuery;
  /** Levels within the selected status. */
  levelCounts: Partial<Record<EventLevel, number>>;
  /** Applications within the selected status, most issues first. */
  appCounts: AppCount[];
  statusCounts: Record<IssueStatus, number>;
  /** Ids of all matching issues, also of the other pages (at most BULK_LIMIT), for actions on all of them. */
  matchingIds: string[];
}

export interface AppCount {
  app: string;
  count: number;
}

export const BULK_ACTIONS = ['resolve', 'reopen', 'delete'] as const;

export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Most issues in one bulk request. */
export const BULK_LIMIT = 1000;

/** POST /app/api/issues/bulk */
export interface BulkRequest {
  action: BulkAction;
  issueIds: string[];
}

export interface BulkResult {
  /** Issues changed or deleted; those that were gone already are not counted. */
  done: number;
}

export interface TagValueCount {
  value: string;
  count: number;
}

export interface TagSummary {
  key: string;
  values: TagValueCount[];
  /** Events (of the sample) that have this tag. */
  total: number;
}

/** GET /app/api/issues/:id?event= */
export interface IssuePageData {
  project: ProjectView | null;
  issue: IssueView;
  stats: IssueStats | null;
  daily: number[];
  /** The event shown in full (?event=<id>, default the latest). */
  event: EventView | null;
  frames: StackFrame[];
  recent: EventView[];
  /** Tag values over the `recent` sample. */
  tags: TagSummary[];
  couchDocUrl: string;
}

export interface QueueCount {
  queue: string;
  state: string;
  count: number;
}

export interface ProblemJobView {
  id: string;
  queue: string;
  state: string;
  retryCount: number;
  createdOn: string;
  completedOn: string | null;
  error: string;
}

/** GET /app/api/queue */
export interface QueuePageData {
  queues: string[];
  counts: QueueCount[];
  problems: ProblemJobView[];
}

