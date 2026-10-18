import { inject, injectable } from 'inversify';
import { createHash } from 'node:crypto';
import type { Startable } from '../app/app.models.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import { HttpMailer } from './http-mailer.ts';
import { LogMailer } from './log-mailer.ts';
import type { MailProfile, Mailer } from './notify.models.ts';
import { SmtpMailer } from './smtp-mailer.ts';

/**
 * One mailer per distinct profile (the default and project overrides), reused so SMTP connections are pooled.
 * Profiles change at runtime (Settings in the app), so the pool is small and evicts the oldest entry.
 */
@injectable()
export class MailerPool implements Startable {
  private static readonly MAX_ENTRIES = 32;
  private readonly mailers = new Map<string, Mailer>();
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'mailer' });
  }

  public async start(): Promise<void> {
    this.logger.info('mail transports ready', { envDefault: this.config.mail.defaults.transport });
  }

  public async stop(): Promise<void> {
    for (const m of this.mailers.values()) m.close();
    this.mailers.clear();
  }

  public get(profile: MailProfile): Mailer {
    const key = MailerPool.key(profile);
    let mailer = this.mailers.get(key);
    if (!mailer) {
      mailer = this.create(profile);
      this.mailers.set(key, mailer);
      if (this.mailers.size > MailerPool.MAX_ENTRIES) {
        const [oldestKey, oldest] = this.mailers.entries().next().value as [string, Mailer];
        oldest.close();
        this.mailers.delete(oldestKey);
      }
    }
    return mailer;
  }

  /** Only the block the transport uses matters (switching away from SMTP must not keep its connection). */
  private static key(p: MailProfile): string {
    const relevant = p.transport === 'http' ? ['http', p.http] : p.transport === 'smtp' ? ['smtp', p.smtp] : ['log'];
    return createHash('sha256').update(JSON.stringify(relevant)).digest('hex');
  }

  private create(profile: MailProfile): Mailer {
    switch (profile.transport) {
      case 'http':
        return new HttpMailer(profile.http, this.config.mail.httpTimeoutMs);
      case 'smtp':
        return new SmtpMailer(profile.smtp, this.config.mail.smtpTimeoutMs);
      case 'log':
        return new LogMailer(this.logger.child({ transport: 'log' }));
    }
  }
}
