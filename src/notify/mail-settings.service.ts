import { inject, injectable } from 'inversify';
import { HttpError } from '../api/http-error.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import { MailRejectedError } from './mail-rejected.error.ts';
import { MailProfiles } from './mail-profiles.ts';
import type { MailerPool } from './mailer-pool.ts';
import type { MailProfile, MailSettingsDoc, MailSettingsInput, MailSettingsView, MailTestResult, SmtpMailProfile } from './notify.models.ts';

/**
 * The one place of the e-mail settings: who gets the alerts (every project) and, optionally, an SMTP server.
 * Saved in the app (CouchDB `settings:mail`), until then from .env (MAIL_TO, MAIL_TRANSPORT...). Without an SMTP
 * host the server's own delivery from .env is used (SMTP, an HTTP mail service, or the log - set in code/.env, never
 * in the app). The saved document is cached briefly; saving refreshes it at once.
 */
@injectable()
export class MailSettingsService {
  public static readonly DOC_ID = 'settings:mail';
  private static readonly CACHE_MS = 15_000;
  private cached: { doc: MailSettingsDoc | null; at: number } | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.CouchClient) private readonly couch: CouchClient,
    @inject(TYPES.MailerPool) private readonly pool: MailerPool,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'mail-settings' });
  }

  public async view(): Promise<MailSettingsView> {
    const doc = await this.doc();
    const smtp = this.smtpOf(doc);
    return {
      recipients: this.recipientsOf(doc),
      smtp: MailProfiles.smtpView(smtp),
      subjectPrefix: doc?.subjectPrefix ?? this.config.mail.subjectPrefix,
      delivery: smtp.host ? 'smtp' : 'server',
      source: doc ? 'app' : 'env',
      updatedAt: doc?.updatedAt ?? null,
    };
  }

  /** Validates (400 with what is missing) and stores the settings. */
  public async save(input: MailSettingsInput): Promise<MailSettingsView> {
    const current = await this.doc();
    const smtp = MailProfiles.mergeSmtp(input.smtp, this.smtpOf(current));
    const problems = MailProfiles.smtpProblems(smtp);
    if (problems.length) throw new HttpError(400, 'E-mail settings are incomplete', problems);
    const next: MailSettingsDoc = {
      _id: MailSettingsService.DOC_ID,
      type: 'settings',
      recipients: input.recipients,
      smtp,
      subjectPrefix: input.subjectPrefix,
      updatedAt: new Date().toISOString(),
    };
    if ((await this.couch.create(next)) === 'exists') {
      await this.couch.update<MailSettingsDoc>(MailSettingsService.DOC_ID, (doc) => {
        const { profile: _legacy, ...rest } = doc;
        return { ...rest, ...next, _rev: doc._rev };
      });
    }
    this.cached = { doc: next, at: Date.now() };
    this.logger.info('e-mail settings saved', { recipients: input.recipients.length, delivery: smtp.host ? 'smtp' : 'server' });
    return this.view();
  }

  /** Who gets the alerts of every project. */
  public async recipients(): Promise<string[]> {
    return this.recipientsOf(await this.doc());
  }

  /** The profile alerts go through. */
  public async profile(): Promise<MailProfile> {
    return MailProfiles.effective(this.smtpOf(await this.doc()), this.config.mail.defaults);
  }

  public async subjectPrefix(): Promise<string> {
    return (await this.doc())?.subjectPrefix ?? this.config.mail.subjectPrefix;
  }

  /** Sends a test e-mail and reports the outcome (never throws for mail errors). */
  public async sendTest(to: string): Promise<MailTestResult> {
    const profile = await this.profile();
    const prefix = await this.subjectPrefix();
    const subject = `${prefix ? `${prefix} ` : ''}LightyErrors test e-mail`;
    const text = 'This is a test e-mail from LightyErrors.\nIf you can read it, alerts about new errors will arrive here too.';
    const html = '<p>This is a test e-mail from <b>LightyErrors</b>.</p><p>If you can read it, alerts about new errors will arrive here too.</p>';
    try {
      const sent = await this.pool.get(profile).send({ to, subject, text, html });
      return { ok: true, to, messageId: sent.messageId, error: null };
    } catch (err) {
      const message = err instanceof MailRejectedError ? `rejected: ${err.message}` : String((err as Error)?.message ?? err);
      this.logger.warn('test e-mail failed', { transport: profile.transport, to, err });
      return { ok: false, to, messageId: '', error: message };
    }
  }

  /** Saved SMTP server; before the first save, the .env SMTP server when .env delivers by SMTP. */
  private smtpOf(doc: MailSettingsDoc | null): SmtpMailProfile {
    if (doc?.smtp) return doc.smtp;
    if (doc?.profile) return doc.profile.transport === 'smtp' ? doc.profile.smtp : MailProfiles.NO_SMTP; // saved before 0.2
    const server = this.config.mail.defaults;
    return server.transport === 'smtp' ? server.smtp : MailProfiles.NO_SMTP;
  }

  private recipientsOf(doc: MailSettingsDoc | null): string[] {
    return doc?.recipients ?? this.config.mail.recipients;
  }

  private async doc(): Promise<MailSettingsDoc | null> {
    if (this.cached && Date.now() - this.cached.at < MailSettingsService.CACHE_MS) return this.cached.doc;
    const doc = await this.couch.get<MailSettingsDoc>(MailSettingsService.DOC_ID);
    this.cached = { doc: doc && doc.type === 'settings' ? doc : null, at: Date.now() };
    return this.cached.doc;
  }
}
