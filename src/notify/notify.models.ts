/** One e-mail to one recipient. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailContent = Omit<MailMessage, 'to'>;

export interface SentMail {
  /** Id returned by the transport (SMTP message id, HTTP response id) - may be empty. */
  messageId: string;
}

export const MAIL_TRANSPORTS = ['http', 'smtp', 'log'] as const;

export type MailTransportName = (typeof MAIL_TRANSPORTS)[number];

export const MAIL_HTTP_BODY_FORMATS = ['html', 'text'] as const;

export type MailHttpBodyFormat = (typeof MAIL_HTTP_BODY_FORMATS)[number];

/** How e-mails leave the app. Temporary failures throw (the job is retried); permanent ones throw MailRejectedError. */
export interface Mailer {
  readonly transport: MailTransportName;
  /** Upper bound of one send() including all of its timeouts (used to budget a notify job). */
  readonly maxSendMs: number;
  start(): Promise<void>;
  stop(): Promise<void>;
  send(message: MailMessage): Promise<SentMail>;
}

/** Body of the HTTP mail service request (MAIL_TRANSPORT=http). */
export interface HttpMailRequest {
  to: string;
  subject: string;
  body: string;
  pw: string;
}

/** What the notify worker did (stored as the pg-boss job output). */
export interface NotifyOutcome {
  issueId: string;
  result: 'sent' | 'failed' | 'skipped' | 'already-done';
  deliveredTo: string[];
  rejected: string[];
}
