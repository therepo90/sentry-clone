import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { HttpMailer } from './http-mailer.ts';
import { LogMailer } from './log-mailer.ts';
import type { Mailer } from './notify.models.ts';
import { SmtpMailer } from './smtp-mailer.ts';

/** Picks the mail transport from MAIL_TRANSPORT. */
@injectable()
export class MailerFactory {
  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) private readonly logger: Logger,
  ) {}

  public create(): Mailer {
    switch (this.config.mail.transport) {
      case 'http':
        return new HttpMailer(this.config, this.logger);
      case 'smtp':
        return new SmtpMailer(this.config, this.logger);
      case 'log':
        return new LogMailer(this.logger);
    }
  }
}
