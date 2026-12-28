import type { CouchDoc } from '../storage/couch.models.ts';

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

export interface HttpMailProfile {
  /** POST { to, subject, body } as JSON here. */
  url: string;
  /**
   * Optional secret of a particular service, sent as `pw` only when set (MAIL_HTTP_PASSWORD in .env). Not part of the
   * app's forms: a project's own HTTP service gets just { to, subject, body }.
   */
  password: string;
  /** What goes into `body`. */
  bodyFormat: MailHttpBodyFormat;
  /** Which account of the owner's mail service sends: added as `sender` when set (MAIL_HTTP_SENDER). */
  sender: string;
}

export interface SmtpMailProfile {
  host: string;
  port: number;
  /** true = TLS from the start (465); false = STARTTLS when offered (587/25) or plain (Mailpit). */
  secure: boolean;
  /** Empty = no SMTP authentication. */
  user: string;
  password: string;
  from: string;
}

/**
 * How e-mails leave the app. The server's own profile comes from .env (MAIL_TRANSPORT: smtp, http or log - the HTTP
 * mail service and "log" exist only there, in code/config); the app can only point delivery at an SMTP server.
 */
export interface MailProfile {
  transport: MailTransportName;
  http: HttpMailProfile;
  smtp: SmtpMailProfile;
}

/** The SMTP block as shown to the app: the password replaced by "is it set". */
export type SmtpSettingsView = Omit<SmtpMailProfile, 'password'> & { passwordSet: boolean };

/** The SMTP block as sent by the app: an empty or missing password keeps the stored one. */
export type SmtpSettingsInput = Omit<SmtpMailProfile, 'password'> & { password?: string };

/** The e-mail settings - one place for all projects - stored in CouchDB as `settings:mail`; until saved, .env is used. */
export interface MailSettingsDoc extends CouchDoc {
  type: 'settings';
  /** Who gets an e-mail about a new (or returning) issue of any project. */
  recipients: string[];
  /** host '' = the server's own delivery from .env. */
  smtp: SmtpMailProfile;
  subjectPrefix: string;
  updatedAt: string;
  /** Saved before 0.2 (a whole profile); read once, dropped on the next save. */
  profile?: MailProfile;
}

/** GET/PUT /app/api/settings/mail */
export interface MailSettingsView {
  recipients: string[];
  smtp: SmtpSettingsView;
  subjectPrefix: string;
  /** smtp = the SMTP server above; server = the server's own delivery (configured in .env, not in the app). */
  delivery: 'smtp' | 'server';
  /** env = never saved in the app, .env values are used. */
  source: 'app' | 'env';
  updatedAt: string | null;
}

export interface MailSettingsInput {
  recipients: string[];
  smtp: SmtpSettingsInput;
  subjectPrefix: string;
}

export interface MailTestResult {
  ok: boolean;
  to: string;
  messageId: string;
  error: string | null;
}

/** How e-mails are sent through one profile. Temporary failures throw (retried); permanent ones throw MailRejectedError. */
export interface Mailer {
  readonly transport: MailTransportName;
  /** Upper bound of one send() including all of its timeouts (used to budget a notify job). */
  readonly maxSendMs: number;
  send(message: MailMessage): Promise<SentMail>;
  close(): void;
}

/** Body of the HTTP mail service request (transport http); `pw` and `sender` only when the profile has them. */
export interface HttpMailRequest {
  to: string;
  subject: string;
  body: string;
  pw?: string;
  sender?: string;
}

/** What the notify worker did (stored as the pg-boss job output). */
export interface NotifyOutcome {
  issueId: string;
  result: 'sent' | 'failed' | 'skipped' | 'already-done';
  deliveredTo: string[];
  rejected: string[];
}
