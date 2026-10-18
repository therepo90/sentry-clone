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

export interface RequestInfo {
  method: string;
  url: string;
}

/** A reported event after validation, with every optional field filled in. */
export interface ReportedEvent {
  eventId: string;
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
  extra: Record<string, unknown>;
  user: Record<string, string>;
  request: RequestInfo | null;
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

export type NotificationStatus = 'pending' | 'sent' | 'skipped';

export interface IssueNotification {
  status: NotificationStatus;
  at: string | null;
  recipients: string[];
  messageId: string | null;
  /** Why it was skipped. */
  reason: string | null;
}

/**
 * A group of events with the same fingerprint, stored as `issue:<issueId>`. Written once when the
 * first event arrives and updated only when the e-mail went out; counts come from the events.
 */
export interface IssueDoc extends CouchDoc {
  type: 'issue';
  issueId: string;
  projectSlug: string;
  title: string;
  culprit: string;
  level: EventLevel;
  /** The parts the issue id was computed from. */
  fingerprint: string[];
  firstEventId: string;
  createdAt: string;
  notification: IssueNotification;
}

export interface Fingerprint {
  issueId: string;
  parts: string[];
  title: string;
  culprit: string;
}

export interface IssueStats {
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
