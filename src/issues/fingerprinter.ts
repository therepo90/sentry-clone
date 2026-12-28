import { inject, injectable } from 'inversify';
import { createHash } from 'node:crypto';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Fingerprint, ReportedEvent } from './issues.models.ts';

/**
 * Decides which issue an event belongs to.
 *  1. the client's `fingerprint`, when given;
 *  2. otherwise exception type + the top FINGERPRINT_FRAMES stack frames without line/column numbers,
 *     query strings and content hashes (so a redeploy or a different message keeps the issue);
 *  3. otherwise exception type + the message with ids/numbers replaced by placeholders.
 */
@injectable()
export class Fingerprinter {
  private static readonly ID_LENGTH = 32;
  private static readonly MAX_TITLE = 200;
  private static readonly MAX_PART = 500;
  private static readonly UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  private static readonly HEX = /\b(?:0x)?[0-9a-f]{8,}\b/gi;
  private static readonly NUMBER = /\d+(?:\.\d+)?/g;

  public constructor(@inject(TYPES.Config) private readonly config: AppConfig) {}

  public compute(projectSlug: string, event: ReportedEvent): Fingerprint {
    const exception = event.exception;
    const frames = exception ? Fingerprinter.frames(exception.stacktrace) : [];
    let parts: string[];
    if (event.fingerprint.length > 0) {
      parts = ['custom', ...event.fingerprint];
    } else if (exception && frames.length > 0) {
      parts = ['stack', exception.type, ...frames.slice(0, this.config.events.fingerprintFrames)];
    } else {
      parts = ['message', exception?.type ?? '', Fingerprinter.normalizeMessage(exception?.value || event.message)];
    }
    // the same error of two applications is two issues; events from before `app` keep their issue
    const owner = event.app ? `${projectSlug}\napp:${event.app}` : projectSlug;
    const issueId = createHash('sha256')
      .update(`${owner}\n${parts.join('\n')}`)
      .digest('hex')
      .slice(0, Fingerprinter.ID_LENGTH);
    return { issueId, parts, title: Fingerprinter.title(event), culprit: exception ? Fingerprinter.culprit(exception.stacktrace) : '' };
  }

  /** Recognized stack frames, normalized, top first. */
  public static frames(stacktrace: string): string[] {
    const frames: string[] = [];
    for (const raw of stacktrace.split(/\r?\n/)) {
      const line = raw.trim();
      let frame: string | null = null;
      if (line.startsWith('at ')) frame = line.slice(3); // V8 / Node: at fn (file:10:5)
      else if (/^File ".+", line \d+/.test(line)) frame = line; // Python: File "x.py", line 3, in fn
      else if (/^[^\s@]*@\S+:\d+/.test(line)) frame = line; // Firefox / Safari: fn@file:10:5
      if (frame !== null) frames.push(Fingerprinter.normalizeFrame(frame));
    }
    return frames.filter(Boolean);
  }

  public static normalizeFrame(frame: string): string {
    return frame
      .replace(/:\d+(?::\d+)?(?=\)?$)/, '') // line:column at the end
      .replace(/, line \d+/, '') // python line
      .replace(/\?[^\s):]*/g, '') // ?v=123 cache busters
      .replace(Fingerprinter.UUID, '<uuid>')
      .replace(Fingerprinter.HEX, '<hash>') // bundle hashes: main.3f9a1c2b.js
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, Fingerprinter.MAX_PART);
  }

  /** Where it happened, for people: the top frame without line/column numbers but with the real file name. */
  public static culprit(stacktrace: string): string {
    for (const raw of stacktrace.split(/\r?\n/)) {
      const line = raw.trim();
      const frame = line.startsWith('at ') ? line.slice(3) : /^File ".+", line \d+/.test(line) || /^[^\s@]*@\S+:\d+/.test(line) ? line : null;
      if (frame !== null) {
        return frame
          .replace(/:\d+(?::\d+)?(?=\)?$)/, '')
          .replace(/, line \d+/, '')
          .replace(/\?[^\s):]*/g, '')
          .trim()
          .slice(0, Fingerprinter.MAX_PART);
      }
    }
    return '';
  }

  public static normalizeMessage(message: string): string {
    return message
      .replace(Fingerprinter.UUID, '<uuid>')
      .replace(Fingerprinter.HEX, '<hex>')
      .replace(Fingerprinter.NUMBER, '<n>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, Fingerprinter.MAX_PART);
  }

  private static title(event: ReportedEvent): string {
    const e = event.exception;
    const text = e ? (e.value ? `${e.type}: ${e.value}` : e.type) : event.message;
    const firstLine = text.split(/\r?\n/, 1)[0]?.trim() ?? '';
    return (firstLine || '(no message)').slice(0, Fingerprinter.MAX_TITLE);
  }
}
