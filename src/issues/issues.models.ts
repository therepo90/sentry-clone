import type { CouchDoc } from '../storage/couch.models.ts';

export const EVENT_LEVELS = ['fatal', 'error', 'warning', 'info', 'debug'] as const;

export type EventLevel = (typeof EVENT_LEVELS)[number];

export interface ExceptionInfo {
  /** Error class, e.g. TypeError. */
  type: string;
  /** Error message. */
  value: string;
  /** Raw stack trace as the runtime printed it (V8/Node, Firefox/Safari and Python formats are understood). */
  stacktrace: string;
}

export const LOG_LEVELS = ['debug', 'log', 'info', 'warning', 'error'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

/** One line of the reporting app's log before the event (console.* / Lighty.addLog), like Sentry's breadcrumbs. */
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: Record<string, unknown>;
}

export interface RequestInfo {
  method: string;
  url: string;
}

/** A reported event after validation, with every optional field filled in. */
export interface ReportedEvent {
  eventId: string;
  /** Name of the application that reported it: many can share a project. Missing on events from before it was required. */
  app: string;
  /** When it happened according to the client (defaults to the time we received it). */
  timestamp: string;
  level: EventLevel;
  message: string;
  exception: ExceptionInfo | null;
  /** Client-defined grouping; replaces the automatic fingerprint when not empty. */
  fingerprint: string[];
  environment: string;
  release: string;
  serverName: string;
  tags: Record<string, string>;
  /** What the event is about (client `extra` / setContext). */
  extra: Record<string, unknown>;
  user: Record<string, string>;
  request: RequestInfo | null;
  /** The app's recent log lines, oldest first (empty for events stored before logs existed). */
  logs: LogEntry[];
}

/** One occurrence, stored as `event:<eventId>`. */
export interface EventDoc extends CouchDoc, Omit<ReportedEvent, 'fingerprint'> {
  type: 'event';
  projectSlug: string;
  issueId: string;
  receivedAt: string;
  receivedAtMs: number;
  fingerprint: string[];
}

export type NotificationStatus = 'pending' | 'sent' | 'skipped' | 'failed';

export const ISSUE_STATUSES = ['unresolved', 'resolved'] as const;

export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/**
 * E-mail state of an issue. Mails go out one recipient at a time and every delivery is recorded, so a
 * retried job continues where the previous attempt stopped instead of mailing everybody again.
 */
export interface IssueNotification {
  /** pending until every recipient was handled; then sent (>= 1 delivered), failed (all rejected) or skipped. */
  status: NotificationStatus;
  at: string | null;
  deliveredTo: string[];
  /** Recipients the mail service refused permanently (not retried). */
  rejected: string[];
  /** Why it was skipped / what was rejected. */
  reason: string | null;
  /** 0 = the first appearance; n = the n-th time the issue came back after being resolved. */
  round: number;
}

export type DeliveryOutcome = 'delivered' | 'rejected';

/**
 * A group of events with the same fingerprint, stored as `issue:<issueId>`. Written once when the
 * first event arrives and updated only when the e-mail went out; counts come from the events.
 */
export interface IssueDoc extends CouchDoc {
  type: 'issue';
  issueId: string;
  projectSlug: string;
  /** Missing on issues from before events had to name their application. */
  app?: string;
  title: string;
  culprit: string;
  level: EventLevel;
  /** The parts the issue id was computed from. */
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: IssueNotification;
  /** Missing on documents from before resolving existed = unresolved. */
  status?: IssueStatus;
  resolvedAt?: string | null;
  /** The last time the issue was resolved, kept when it comes back: the counter shows only events received after it. */
  countedFrom?: string | null;
  /** How often the issue came back after being resolved. */
  regressions?: number;
}

export interface Fingerprint {
  issueId: string;
  parts: string[];
  title: string;
  culprit: string;
}

export interface IssueStats {
  /** Events since the issue was last resolved. */
  count: number;
  firstSeen: string;
  lastSeen: string;
}

export interface IssueSummary {
  issue: IssueDoc;
  stats: IssueStats;
}

export interface EnsuredIssue {
  issue: IssueDoc;
  created: boolean;
}

export interface ProjectTotals {
  issues: number;
  events: number;
  lastSeen: string | null;
}
