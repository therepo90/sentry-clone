import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { MailMessage, Mailer, SentMail } from './notify.models.ts';

/** MAIL_TRANSPORT=log (dev): writes the e-mail to the log instead of sending it. Counts as delivered. */
@injectable()
export class LogMailer implements Mailer {
  public readonly transport = 'log' as const;
  public readonly maxSendMs = 0;
  private readonly logger: Logger;

  public constructor(@inject(TYPES.Logger) logger: Logger) {
    this.logger = logger.child({ component: 'mailer', transport: 'log' });
  }

  public async start(): Promise<void> {
    this.logger.warn('MAIL_TRANSPORT=log: e-mails are only written to the log');
  }

  public async stop(): Promise<void> {}

  public async send(message: MailMessage): Promise<SentMail> {
    this.logger.info('mail (log transport)', { to: message.to, subject: message.subject, text: message.text });
    return { messageId: '' };
  }
}
