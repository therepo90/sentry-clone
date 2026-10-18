import { injectable } from 'inversify';
import type { StackFrame } from './dashboard.models.ts';

/** Splits a raw stack trace into frames for display (V8/Node, Firefox/Safari, Python). Unknown lines are kept as text. */
@injectable()
export class StackParser {
  private static readonly V8_WITH_FN = /^at (?:async )?(.+?) \((.+?)(?::(\d+))?(?::(\d+))?\)$/;
  private static readonly V8_NO_FN = /^at (?:async )?(.+?)(?::(\d+))?(?::(\d+))?$/;
  private static readonly GECKO = /^([^@\s]*)@(.+?)(?::(\d+))?(?::(\d+))?$/;
  private static readonly PYTHON = /^File "(.+)", line (\d+)(?:, in (.+))?$/;
  private static readonly LIBRARY = /node_modules|node:internal|^internal\/|<anonymous>|site-packages|\/usr\/lib\/python/;

  /** Frames top first (where the error was thrown first). */
  public parse(stacktrace: string): StackFrame[] {
    const frames: StackFrame[] = [];
    const lines = stacktrace.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.trim();
      if (!line) continue;
      let m: RegExpMatchArray | null;
      if ((m = line.match(StackParser.V8_WITH_FN))) frames.push(this.frame(m[1]!, m[2]!, m[3], m[4], line));
      else if (line.startsWith('at ') && (m = line.match(StackParser.V8_NO_FN))) frames.push(this.frame('', m[1]!, m[2], m[3], line));
      else if ((m = line.match(StackParser.PYTHON))) {
        // python prints the source line under the frame
        const next = lines[i + 1]?.trim() ?? '';
        const code = next && !next.startsWith('File "') && !/^\w+(Error|Exception)\b/.test(next) ? next : '';
        if (code) i++;
        frames.push({ ...this.frame(m[3] ?? '', m[1]!, m[2], undefined, line), code });
      } else if (/^[^\s@]*@\S+:\d+/.test(line) && (m = line.match(StackParser.GECKO))) frames.push(this.frame(m[1]!, m[2]!, m[3], m[4], line));
    }
    // python lists the innermost call last - show it first like the others
    return /^Traceback/m.test(stacktrace) ? frames.reverse() : frames;
  }

  private frame(fn: string, file: string, line: string | undefined, col: string | undefined, raw: string): StackFrame {
    return {
      fn: fn || '(anonymous)',
      file,
      line: line ? Number(line) : null,
      column: col ? Number(col) : null,
      inApp: !StackParser.LIBRARY.test(file),
      code: '',
      raw,
    };
  }
}
