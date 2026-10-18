/*
 * JSON from the API's /app/api/* (mirrors src/dashboard/dashboard.models.ts in the API - change both together).
 */

export type Level = 'fatal' | 'error' | 'warning' | 'info' | 'debug';
export const LEVELS: readonly Level[] = ['fatal', 'error', 'warning', 'info', 'debug'];

export type IssueSort = 'last' | 'first' | 'events';

export interface NavProject {
  slug: string;
  name: string;
  issues: number;
}

export interface Session {
  generatedAt: string;
  refreshSec: number;
  couchUrl: string;
  mailUiUrl: string;
  publicUrl: string;
  nav: NavProject[];
  chartDays: number;
  /** UTC day number (days since 1970-01-01) of the first chart bar. */
  firstDay: number;
}

export interface Project {
  slug: string;
  name: string;
  key: string;
  notifyEmails: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTotals {
  issues: number;
  events: number;
  lastSeen: string | null;
}

export interface ProjectCard {
  project: Project;
  totals: ProjectTotals;
  daily: number[];
}

export interface Overview {
  projects: ProjectCard[];
}

export type NotificationStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface Notification {
  status: NotificationStatus;
  at: string | null;
  deliveredTo: string[];
  rejected: string[];
  reason: string | null;
}

export interface Issue {
  issueId: string;
  projectSlug: string;
  title: string;
  culprit: string;
  level: Level;
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: Notification;
}

export interface IssueStats {
  count: number;
  firstSeen: string;
  lastSeen: string;
}

export interface IssueRow {
  issue: Issue;
  stats: IssueStats;
  daily: number[];
}

export interface IssueQuery {
  q: string;
  level: Level | '';
  sort: IssueSort;
  page: number;
}

export interface ProjectPage {
  project: Project;
  dsn: string;
  rows: IssueRow[];
  total: number;
  matching: number;
  page: number;
  pages: number;
  query: IssueQuery;
  levelCounts: Partial<Record<Level, number>>;
}

export interface StackFrame {
  fn: string;
  file: string;
  line: number | null;
  column: number | null;
  inApp: boolean;
  code: string;
  raw: string;
}

export interface ErrorEvent {
  eventId: string;
  projectSlug: string;
  issueId: string;
  receivedAt: string;
  timestamp: string;
  level: Level;
  message: string;
  exception: { type: string; value: string; stacktrace: string } | null;
  fingerprint: string[];
  environment: string;
  release: string;
  serverName: string;
  tags: Record<string, string>;
  user: Record<string, string>;
  extra: Record<string, unknown>;
  request: { method: string; url: string } | null;
}

export interface TagSummary {
  key: string;
  values: { value: string; count: number }[];
  total: number;
}

export interface IssuePage {
  project: Project | null;
  issue: Issue;
  stats: IssueStats | null;
  daily: number[];
  event: ErrorEvent | null;
  frames: StackFrame[];
  recent: ErrorEvent[];
  tags: TagSummary[];
  couchDocUrl: string;
}

export interface QueuePage {
  queues: string[];
  counts: { queue: string; state: string; count: number }[];
  problems: {
    id: string;
    queue: string;
    state: string;
    retryCount: number;
    createdOn: string;
    completedOn: string | null;
    error: string;
  }[];
}

/** The data layer the pages use: the real API or the mock (npm run dev:mock). */
export interface Api {
  session(): Promise<Session>;
  overview(): Promise<Overview>;
  project(slug: string, search: string): Promise<ProjectPage>;
  issue(issueId: string, eventId: string | null): Promise<IssuePage>;
  queue(): Promise<QueuePage>;
}
