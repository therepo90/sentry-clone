import got, { type Got } from 'got';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { MailRejectedError } from './mail-rejected.error.ts';
import type { HttpMailRequest, MailMessage, Mailer, SentMail } from './notify.models.ts';

/**
 * MAIL_TRANSPORT=http: POST { to, subject, body, pw } as JSON to MAIL_HTTP_URL (one recipient per request).
 * 2xx = sent; 408/429/5xx/network = temporary (job retried); other 4xx = rejected for good.
 */
@injectable()
export class HttpMailer implements Mailer {
  public readonly transport = 'http' as const;
  private static readonly RETRYABLE_STATUS = new Set([408, 425, 429]);
  private readonly http: Got;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'mailer', transport: 'http' });
    // no automatic retries here: pg-boss retries the job with backoff
    this.http = got.extend({ throwHttpErrors: false, retry: { limit: 0 }, timeout: { request: config.mail.http.timeoutMs } });
  }

  public get maxSendMs(): number {
    return this.config.mail.http.timeoutMs;
  }

  public async start(): Promise<void> {
    this.logger.info('mail via HTTP service', { url: this.config.mail.http.url });
  }

  public async stop(): Promise<void> {}

  public async send(message: MailMessage): Promise<SentMail> {
    const h = this.config.mail.http;
    const body: HttpMailRequest = {
      to: message.to,
      subject: message.subject,
      body: h.bodyFormat === 'html' ? message.html : message.text,
      pw: h.password,
    };
    const res = await this.http.post(h.url, { json: body });
    const status = res.statusCode;
    if (status >= 200 && status < 300) return { messageId: HttpMailer.idFrom(res.body) };
    const detail = `mail service answered HTTP ${status}: ${String(res.body).slice(0, 300)}`;
    if (status >= 400 && status < 500 && !HttpMailer.RETRYABLE_STATUS.has(status)) throw new MailRejectedError(detail, message.to);
    throw new Error(detail);
  }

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
