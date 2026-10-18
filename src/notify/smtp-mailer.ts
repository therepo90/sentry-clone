import { inject, injectable } from 'inversify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { MailRejectedError } from './mail-rejected.error.ts';
import type { MailMessage, Mailer, SentMail } from './notify.models.ts';

/** MAIL_TRANSPORT=smtp via nodemailer. SMTP 5xx for the recipient = rejected for good; everything else is retried. */
@injectable()
export class SmtpMailer implements Mailer {
  public readonly transport = 'smtp' as const;
  private transporter: Transporter | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'mailer', transport: 'smtp' });
  }

  /** connection + greeting + socket timeouts */
  public get maxSendMs(): number {
    return 3 * this.config.mail.smtp.timeoutMs;
  }

  public async start(): Promise<void> {
    const m = this.config.mail.smtp;
    this.transporter = nodemailer.createTransport({
      host: m.host,
      port: m.port,
      secure: m.secure,
      ...(m.user ? { auth: { user: m.user, pass: m.password } } : {}),
      connectionTimeout: m.timeoutMs,
      greetingTimeout: m.timeoutMs,
      socketTimeout: m.timeoutMs,
    });
    // Do not block startup on SMTP: e-mails wait in the queue until it works.
    void this.transporter.verify().then(
      () => this.logger.info('smtp reachable', { host: m.host, port: m.port }),
      (err: unknown) => this.logger.warn('smtp not reachable yet (notifications will be retried)', { host: m.host, port: m.port, err }),
    );
  }

  public async stop(): Promise<void> {
    this.transporter?.close();
    this.transporter = null;
  }

  public async send(message: MailMessage): Promise<SentMail> {
    if (!this.transporter) throw new Error('SMTP mailer not started');
    try {
      const info = await this.transporter.sendMail({
        from: this.config.mail.smtp.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { messageId: String(info.messageId ?? '') };
    } catch (err) {
      const code = (err as { responseCode?: number }).responseCode;
      if (typeof code === 'number' && code >= 500 && code < 600) {
        throw new MailRejectedError(`SMTP ${code}: ${(err as Error).message}`, message.to);
      }
      throw err;
    }
  }
}
