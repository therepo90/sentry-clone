import nodemailer, { type Transporter } from 'nodemailer';
import { MailRejectedError } from './mail-rejected.error.ts';
import type { MailMessage, Mailer, SentMail, SmtpMailProfile } from './notify.models.ts';

/** Transport smtp via nodemailer. SMTP 5xx = rejected for good; everything else is retried. Created by MailerPool. */
export class SmtpMailer implements Mailer {
  public readonly transport = 'smtp' as const;
  private transporter: Transporter | null = null;

  public constructor(
    private readonly profile: SmtpMailProfile,
    private readonly timeoutMs: number,
  ) {}

  /** connection + greeting + socket timeouts */
  public get maxSendMs(): number {
    return 3 * this.timeoutMs;
  }

  public async send(message: MailMessage): Promise<SentMail> {
    try {
      const info = await this.connection().sendMail({
        from: this.profile.from,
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

  public close(): void {
    this.transporter?.close();
    this.transporter = null;
  }

  /** nodemailer connects on the first send, not here. */
  private connection(): Transporter {
    if (!this.transporter) {
      const p = this.profile;
      this.transporter = nodemailer.createTransport({
        host: p.host,
        port: p.port,
        secure: p.secure,
        ...(p.user ? { auth: { user: p.user, pass: p.password } } : {}),
        connectionTimeout: this.timeoutMs,
        greetingTimeout: this.timeoutMs,
        socketTimeout: this.timeoutMs,
      });
    }
    return this.transporter;
  }
}
