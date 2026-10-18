export interface MailMessage {
  to: string[];
  subject: string;
  text: string;
  html: string;
}

export interface SentMail {
  messageId: string;
  accepted: string[];
  rejected: string[];
}

/** What the notify worker did (stored as the pg-boss job output). */
export interface NotifyOutcome {
  issueId: string;
  result: 'sent' | 'skipped' | 'already-done';
  recipients: string[];
  messageId: string | null;
}
