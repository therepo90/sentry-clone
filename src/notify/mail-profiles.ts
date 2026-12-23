import type { MailProfile, SmtpMailProfile, SmtpSettingsInput, SmtpSettingsView } from './notify.models.ts';

/** Pure helpers for the SMTP block of the e-mail settings: hide the password, keep it when left empty, check it. */
export class MailProfiles {
  public static readonly NO_SMTP: SmtpMailProfile = { host: '', port: 587, secure: false, user: '', password: '', from: '' };

  public static smtpView(smtp: SmtpMailProfile): SmtpSettingsView {
    const { password, ...rest } = smtp;
    return { ...rest, passwordSet: password !== '' };
  }

  /**
   * An empty or missing password keeps the current one (the app never sees stored secrets), but only for the same
   * host: otherwise anyone in the app could read the password by pointing the settings at a server of their own.
   */
  public static mergeSmtp(input: SmtpSettingsInput, current: SmtpMailProfile | null): SmtpMailProfile {
    const sameHost = current !== null && input.host.trim().toLowerCase() === current.host.trim().toLowerCase();
    return {
      host: input.host,
      port: input.port,
      secure: input.secure,
      user: input.user,
      from: input.from,
      password: input.password || (sameHost ? current.password : ''),
    };
  }

  /** What is missing for SMTP to work. An empty host is fine: the server's own delivery (.env) is used. */
  public static smtpProblems(smtp: SmtpMailProfile): { path: string; message: string }[] {
    if (!smtp.host) return [];
    const out: { path: string; message: string }[] = [];
    if (!(smtp.port >= 1 && smtp.port <= 65_535)) out.push({ path: 'smtp.port', message: 'a port between 1 and 65535' });
    if (smtp.from.trim().length < 3) out.push({ path: 'smtp.from', message: 'the sender, e.g. LightyErrors <errors@example.com>' });
    if (smtp.user && !smtp.password) out.push({ path: 'smtp.password', message: 'the password for the SMTP user' });
    return out;
  }

  /** The profile alerts go through: the SMTP server from the app when it has a host, else the server's own (.env). */
  public static effective(smtp: SmtpMailProfile | null, server: MailProfile): MailProfile {
    return smtp?.host ? { ...server, transport: 'smtp', smtp } : server;
  }
}
