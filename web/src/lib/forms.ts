import type { SmtpInput, SmtpView } from './api.models.ts';
import { ApiError, type FieldProblem } from './http-api.ts';

/** Problems of one field (path like "smtp.host" or "mail.smtp.host"). */
export function problemsFor(problems: FieldProblem[], path: string): string[] {
  return problems.filter((p) => p.path === path).map((p) => p.message);
}

/** Field problems of a failed request, or [] for other errors. */
export function fieldProblems(err: unknown): FieldProblem[] {
  return err instanceof ApiError ? err.details : [];
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.details.length ? `${err.message}: ${err.details.map((d) => `${d.path} - ${d.message}`).join('; ')}` : err.message;
  return 'Cannot reach the server.';
}

/** One e-mail per line or separated by commas/spaces. */
export function parseEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
}

/** "My Shop!" -> "my-shop" */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

/** Editable copy of the stored SMTP server; the password starts empty (= keep the stored one). */
export function smtpInput(v: SmtpView | null): SmtpInput {
  return { host: v?.host ?? '', port: v?.port ?? 587, secure: v?.secure ?? false, user: v?.user ?? '', from: v?.from ?? '', password: '' };
}
