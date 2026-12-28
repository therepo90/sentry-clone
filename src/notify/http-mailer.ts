import got, { type Got } from 'got';
import { MailRejectedError } from './mail-rejected.error.ts';
import type { HttpMailProfile, HttpMailRequest, MailMessage, Mailer, SentMail } from './notify.models.ts';

/**
 * Transport http: POST { to, subject, body } as JSON to the profile's URL (one recipient per request), plus `pw` when
 * the profile has a password (a detail of the owner's own service, set in .env).
 * 2xx = sent; 408/425/429/5xx/network = temporary (job retried); other 4xx = rejected for good.
 * Created by MailerPool (not by the DI container).
 */
export class HttpMailer implements Mailer {
  public readonly transport = 'http' as const;
  /** The account of the owner's mail service for alerts: many of them must not spoil the reputation of the public one. */
  private static readonly SENDER = 'internal';
  private static readonly RETRYABLE_STATUS = new Set([408, 425, 429]);
  private readonly http: Got;

  public constructor(
    private readonly profile: HttpMailProfile,
    private readonly timeoutMs: number,
  ) {
    // no automatic retries here: pg-boss retries the job with backoff
    this.http = got.extend({ throwHttpErrors: false, retry: { limit: 0 }, timeout: { request: timeoutMs } });
  }

  public get maxSendMs(): number {
    return this.timeoutMs;
  }

  public async send(message: MailMessage): Promise<SentMail> {
    const body: HttpMailRequest = {
      to: message.to,
      subject: message.subject,
      body: this.profile.bodyFormat === 'html' ? message.html : message.text,
      ...(this.profile.password ? { pw: this.profile.password } : {}),
      sender: HttpMailer.SENDER,
    };
    const res = await this.http.post(this.profile.url, { json: body });
    const status = res.statusCode;
    if (status >= 200 && status < 300) return { messageId: HttpMailer.idFrom(res.body) };
    const detail = `mail service answered HTTP ${status}: ${String(res.body).slice(0, 300)}`;
    if (status >= 400 && status < 500 && !HttpMailer.RETRYABLE_STATUS.has(status)) throw new MailRejectedError(detail, message.to);
    throw new Error(detail);
  }

  public close(): void {}

  /** Uses an id from a JSON answer when there is one ({ id } / { messageId }). */
  private static idFrom(body: unknown): string {
    try {
      const parsed = typeof body === 'string' && body ? (JSON.parse(body) as { id?: unknown; messageId?: unknown }) : null;
      const id = parsed?.messageId ?? parsed?.id;
      return typeof id === 'string' || typeof id === 'number' ? String(id) : '';
    } catch {
      return '';
    }
  }
}
