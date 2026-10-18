import type { Logger } from '../logging/logger.ts';
import type { MailMessage, Mailer, SentMail } from './notify.models.ts';

/** Transport log: writes the e-mail to the log instead of sending it. Counts as delivered. Created by MailerPool. */
export class LogMailer implements Mailer {
  public readonly transport = 'log' as const;
  public readonly maxSendMs = 0;

  public constructor(private readonly logger: Logger) {}

  public async send(message: MailMessage): Promise<SentMail> {
    this.logger.info('mail (log transport)', { to: message.to, subject: message.subject, text: message.text });
    return { messageId: '' };
  }

  public close(): void {}
}
