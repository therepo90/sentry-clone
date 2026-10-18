import type { EventDoc, EventLevel, IssueDoc, IssueNotification, IssueStats, ProjectTotals } from '../issues/issues.models.ts';
import type { Project } from '../projects/projects.models.ts';

/*
 * JSON the app (web/, Svelte) reads from /app/api/*. Dates are ISO strings. web/src/lib/api.models.ts mirrors
 * these types - change both together.
 */

export const ISSUE_SORTS = ['last', 'first', 'events'] as const;

export type IssueSort = (typeof ISSUE_SORTS)[number];

/** A project in the sidebar. */
export interface NavProject {
  slug: string;
  name: string;
  issues: number;
}

/** GET /app/api/session - sidebar, links and chart range. */
export interface SessionData {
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
  project: Project;
  totals: ProjectTotals;
  daily: number[];
}

/** GET /app/api/overview */
export interface OverviewData {
  projects: ProjectCard[];
}

export interface IssueQuery {
  q: string;
  level: EventLevel | '';
  sort: IssueSort;
  page: number;
}

/** An issue as sent to the app (without CouchDB fields). */
export interface IssueView {
  issueId: string;
  projectSlug: string;
  title: string;
  culprit: string;
  level: EventLevel;
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: IssueNotification;
}

/** An event as sent to the app (without CouchDB fields). */
export type EventView = Omit<EventDoc, '_id' | '_rev' | 'type' | 'receivedAtMs'>;

export interface IssueRow {
  issue: IssueView;
  stats: IssueStats;
  daily: number[];
}

/** GET /app/api/projects/:slug/issues?q=&level=&sort=&page= */
export interface ProjectPageData {
  project: Project;
  dsn: string;
  rows: IssueRow[];
  /** All issues of the project / issues matching the filters. */
  total: number;
  matching: number;
  page: number;
  pages: number;
  query: IssueQuery;
  levelCounts: Partial<Record<EventLevel, number>>;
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
  project: Project | null;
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

