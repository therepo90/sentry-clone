import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventDoc, IssueDoc } from '../issues/issues.models.ts';
import type { Project } from '../projects/projects.models.ts';
import type { MailContent } from './notify.models.ts';

export interface ComposeOptions {
  /** Subject prefix from the settings (empty = none). */
  prefix: string;
  /** The issue was resolved and came back. */
  regression: boolean;
}

/** Builds the "new issue" / "issue is back" e-mail (plain text + simple HTML). */
@injectable()
export class IssueMailComposer {
  private static readonly SUBJECT_TITLE_CHARS = 150;
  private static readonly STACK_LINES = 30;

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {}

  public compose(project: Project, issue: IssueDoc, event: EventDoc | null, options: ComposeOptions): MailContent {
    const what = options.regression ? 'Issue is back' : 'New issue';
    const intro = options.regression ? `An issue marked as resolved is back in ${project.name}` : `New issue in ${project.name}`;
    const link = `${this.config.api.publicUrl}/app/issues/${encodeURIComponent(issue.issueId)}`;
    const title = issue.title.replace(/\s+/g, ' ').slice(0, IssueMailComposer.SUBJECT_TITLE_CHARS);
    const stack = (event?.exception?.stacktrace ?? '').split(/\r?\n/).slice(0, IssueMailComposer.STACK_LINES).join('\n');
    const facts: [string, string][] = [
      ['Project', `${project.name} (${project.slug})`],
      ['App', issue.app ?? ''],
      ['Level', issue.level],
      ['Where', issue.culprit],
      ['Environment', event?.environment ?? ''],
      ['Release', event?.release ?? ''],
      ['Server', event?.serverName ?? ''],
      ['URL', event?.request?.url ?? ''],
      ['First seen', issue.createdAt],
    ];
    const shown = facts.filter(([, v]) => v);
    const message = event?.message && event.message !== issue.title ? event.message : '';

    const text = [
      `${intro}: ${issue.title}`,
      '',
      ...shown.map(([k, v]) => `${k}: ${v}`),
      ...(message ? ['', message] : []),
      ...(stack ? ['', stack] : []),
      '',
      `Details: ${link}`,
      '',
      'You get one e-mail per new issue (and one when a resolved issue comes back); repeats are only counted.',
    ].join('\n');

    const e = IssueMailComposer.esc;
    const html = `<div style="font:14px/1.45 system-ui,sans-serif;color:#1d1d1f">
<p style="margin:0 0 6px;color:#6e6e73">${e(intro)}</p>
<h2 style="margin:0 0 12px;font-size:18px;color:#c62828">${e(issue.title)}</h2>
<table style="border-collapse:collapse;font-size:13px">${shown
      .map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#6e6e73">${e(k)}</td><td>${e(v)}</td></tr>`)
      .join('')}</table>
${message ? `<p style="white-space:pre-wrap">${e(message)}</p>` : ''}
${stack ? `<pre style="background:#f2f2f7;padding:10px;border-radius:6px;font-size:12px;overflow:auto">${e(stack)}</pre>` : ''}
<p><a href="${e(link)}">Open the issue</a></p>
<p style="color:#6e6e73;font-size:12px">You get one e-mail per new issue (and one when a resolved issue comes back); repeats are only counted.</p></div>`;

    // stored values are trimmed, so the separator after the prefix is added here
    const prefix = options.prefix ? `${options.prefix} ` : '';
    return { subject: `${prefix}[${issue.app || project.slug}] ${what}: ${title}`, text, html };
  }

  private static esc(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }
}
