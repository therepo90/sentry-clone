/*
 * JSON from the API's /app/api/* (mirrors src/dashboard/dashboard.models.ts in the API - change both together).
 */

export type Level = 'fatal' | 'error' | 'warning' | 'info' | 'debug';
export const LEVELS: readonly Level[] = ['fatal', 'error', 'warning', 'info', 'debug'];

export type IssueSort = 'last' | 'first' | 'events';

export type IssueStatus = 'unresolved' | 'resolved';
export type IssueStatusFilter = IssueStatus | 'all';

/** The SMTP server as the API shows it: the password replaced by passwordSet. */
export interface SmtpView {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  passwordSet: boolean;
}

/** The SMTP server as the app sends it: an empty password keeps the stored one (same host only); an empty host = the server's own delivery. */
export interface SmtpInput {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  password?: string;
}

/** Settings > E-mail: the one place for alert recipients (all projects) and the SMTP server. */
export interface MailSettings {
  recipients: string[];
  smtp: SmtpView;
  subjectPrefix: string;
  /** smtp = the SMTP server above; server = the server's own delivery (set up in its configuration). */
  delivery: 'smtp' | 'server';
  /** env = never saved in the app, the server's configuration is used. */
  source: 'app' | 'env';
  updatedAt: string | null;
}

export interface MailSettingsInput {
  recipients: string[];
  smtp: SmtpInput;
  subjectPrefix: string;
}

export interface MailTestResult {
  ok: boolean;
  to: string;
  messageId: string;
  error: string | null;
}

export interface NavProject {
  slug: string;
  name: string;
  issues: number;
}

export interface Session {
  /** false = the app has no login (APP_LOGIN off): no "Log out". */
  loginRequired: boolean;
  user: string;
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
  dsn: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectUpdate {
  name: string;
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
  round: number;
}

export interface Issue {
  issueId: string;
  projectSlug: string;
  /** The application that reported it; empty for issues from before events had to name it. */
  app: string;
  title: string;
  culprit: string;
  level: Level;
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: Notification;
  status: IssueStatus;
  resolvedAt: string | null;
  regressions: number;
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
  app: string;
  level: Level | '';
  status: IssueStatusFilter;
  sort: IssueSort;
  page: number;
}

/** The issues of a project, or of every project (project null). */
export interface ProjectPage {
  project: Project | null;
  rows: IssueRow[];
  total: number;
  matching: number;
  page: number;
  pages: number;
  query: IssueQuery;
  levelCounts: Partial<Record<Level, number>>;
  appCounts: { app: string; count: number }[];
  statusCounts: Record<IssueStatus, number>;
  /** Ids of all matching issues, also of the other pages. */
  matchingIds: string[];
}

export type BulkAction = 'resolve' | 'reopen' | 'delete';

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
  app: string;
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
  /** What the event is about (client extra / setContext): shown as "Context". */
  extra: Record<string, unknown>;
  request: { method: string; url: string } | null;
  /** The app's log before the event, oldest first (console.* / Lighty.addLog). */
  logs: LogEntry[];
}

export type LogLevel = 'debug' | 'log' | 'info' | 'warning' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: Record<string, unknown>;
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

export interface NewProject {
  slug: string;
  name: string;
}

/** What was deleted together with a project. */
export interface DeletedProject {
  slug: string;
  issues: number;
  events: number;
}

/** The data layer the pages use: the real API or the mock (npm run dev:mock). */
export interface Api {
  login(user: string, password: string): Promise<void>;
  logout(): Promise<void>;
  session(): Promise<Session>;
  overview(): Promise<Overview>;
  createProject(input: NewProject): Promise<Project>;
  getProject(slug: string): Promise<Project>;
  updateProject(slug: string, update: ProjectUpdate): Promise<Project>;
  rotateKey(slug: string): Promise<Project>;
  deleteProject(slug: string): Promise<DeletedProject>;
  project(slug: string, search: string): Promise<ProjectPage>;
  /** The issues of every project. */
  allIssues(search: string): Promise<ProjectPage>;
  /** Returns how many issues were changed or deleted. */
  bulk(action: BulkAction, issueIds: string[]): Promise<number>;
  issue(issueId: string, eventId: string | null): Promise<IssuePage>;
  setIssueStatus(issueId: string, status: IssueStatus): Promise<IssuePage>;
  mailSettings(): Promise<MailSettings>;
  saveMailSettings(input: MailSettingsInput): Promise<MailSettings>;
  testMail(to: string): Promise<MailTestResult>;
  queue(): Promise<QueuePage>;
}
