import { inject, injectable } from 'inversify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { Startable } from '../app/app.models.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { MailMessage, SentMail } from './notify.models.ts';

/** SMTP via nodemailer (Mailpit in dev). Failures throw, so the notify job is retried by pg-boss. */
@injectable()
export class Mailer implements Startable {
  private transport: Transporter | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'mailer' });
  }

  public async start(): Promise<void> {
    const m = this.config.mail;
    this.transport = nodemailer.createTransport({
      host: m.host,
      port: m.port,
      secure: m.secure,
      ...(m.user ? { auth: { user: m.user, pass: m.password } } : {}),
      connectionTimeout: m.timeoutMs,
      greetingTimeout: m.timeoutMs,
      socketTimeout: m.timeoutMs,
    });
    // Do not block startup on SMTP: e-mails wait in the queue until it works.
    void this.transport.verify().then(
      () => this.logger.info('smtp reachable', { host: m.host, port: m.port }),
      (err: unknown) => this.logger.warn('smtp not reachable yet (notifications will be retried)', { host: m.host, port: m.port, err }),
    );
  }

  public async stop(): Promise<void> {
    this.transport?.close();
    this.transport = null;
  }

  public async send(message: MailMessage): Promise<SentMail> {
    if (!this.transport) throw new Error('Mailer not started');
    const info = await this.transport.sendMail({
      from: this.config.mail.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    const address = (a: unknown) => (typeof a === 'string' ? a : String((a as { address?: string }).address ?? a));
    return {
      messageId: String(info.messageId ?? ''),
      accepted: ((info.accepted ?? []) as unknown[]).map(address),
      rejected: ((info.rejected ?? []) as unknown[]).map(address),
    };
  }
}
