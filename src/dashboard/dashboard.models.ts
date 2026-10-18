import type { EventDoc, EventLevel, IssueDoc, IssueStats, IssueSummary, ProjectTotals } from '../issues/issues.models.ts';
import type { Project } from '../projects/projects.models.ts';
import type { ProblemJob, QueueStateCount } from '../queue/queue.models.ts';

export const ISSUE_SORTS = ['last', 'first', 'events'] as const;

export type IssueSort = (typeof ISSUE_SORTS)[number];

/** A project in the sidebar. */
export interface NavProject {
  slug: string;
  name: string;
  issues: number;
}

/** What every dashboard page needs (sidebar, links, chart range). */
export interface PageContext {
  generatedAt: Date;
  refreshSec: number;
  couchUrl: string;
  publicUrl: string;
  nav: NavProject[];
  activeSlug: string | null;
  /** Number of days in the event charts and the UTC day number of the first one. */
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

export interface OverviewData {
  ctx: PageContext;
  projects: ProjectCard[];
}

export interface IssueQuery {
  q: string;
  level: EventLevel | '';
  sort: IssueSort;
  page: number;
}

export interface IssueRow extends IssueSummary {
  daily: number[];
}

export interface ProjectPageData {
  ctx: PageContext;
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

export interface IssuePageData {
  ctx: PageContext;
  project: Project | null;
  issue: IssueDoc;
  stats: IssueStats | null;
  daily: number[];
  /** The event shown in full (?event=<id>, default the latest). */
  event: EventDoc | null;
  frames: StackFrame[];
  recent: EventDoc[];
  /** Tag values over the `recent` sample. */
  tags: TagSummary[];
  couchDocUrl: string;
}

export interface QueuePageData {
  ctx: PageContext;
  counts: QueueStateCount[];
  problems: ProblemJob[];
  queues: string[];
}
