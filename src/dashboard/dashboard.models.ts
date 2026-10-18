import type { EventDoc, IssueDoc, IssueStats, IssueSummary, ProjectTotals } from '../issues/issues.models.ts';
import type { Project } from '../projects/projects.models.ts';
import type { ProblemJob, QueueStateCount } from '../queue/queue.models.ts';

/** Links and settings every dashboard page needs. */
export interface PageContext {
  generatedAt: Date;
  refreshSec: number;
  couchUrl: string;
  mailUiUrl: string;
  publicUrl: string;
}

export interface ProjectOverview {
  project: Project;
  totals: ProjectTotals;
}

export interface OverviewData {
  ctx: PageContext;
  projects: ProjectOverview[];
}

export interface ProjectPageData {
  ctx: PageContext;
  project: Project;
  issues: IssueSummary[];
  totalIssues: number;
  pageSize: number;
}

export interface IssuePageData {
  ctx: PageContext;
  project: Project | null;
  issue: IssueDoc;
  stats: IssueStats | null;
  events: EventDoc[];
  couchDocUrl: string;
}

export interface QueuePageData {
  ctx: PageContext;
  counts: QueueStateCount[];
  problems: ProblemJob[];
  queues: string[];
}
