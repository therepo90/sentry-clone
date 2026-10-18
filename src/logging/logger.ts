import { LOG_LEVELS, type LogFields, type LogLevel } from './logger.models.ts';

/** Structured JSON-lines logger. Create children for per-component / per-job context. */
export class Logger {
  private readonly threshold: number;

  public constructor(
    private readonly level: LogLevel,
    private readonly base: LogFields = {},
  ) {
    this.threshold = LOG_LEVELS.indexOf(level);
  }

  public child(extra: LogFields): Logger {
    return new Logger(this.level, { ...this.base, ...extra });
  }

  public debug(msg: string, fields?: LogFields): void {
    this.write('debug', msg, fields);
  }

  public info(msg: string, fields?: LogFields): void {
    this.write('info', msg, fields);
  }

  public warn(msg: string, fields?: LogFields): void {
    this.write('warn', msg, fields);
  }

  public error(msg: string, fields?: LogFields): void {
    this.write('error', msg, fields);
  }

  private write(level: LogLevel, msg: string, fields: LogFields = {}): void {
    if (LOG_LEVELS.indexOf(level) < this.threshold) return;
    const line: LogFields = { t: new Date().toISOString(), level, msg };
    for (const [k, v] of Object.entries({ ...this.base, ...fields })) line[k] = Logger.serialize(v);
    const out = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    out.write(`${JSON.stringify(line)}\n`);
  }

  private static serialize(value: unknown): unknown {
    if (value instanceof Error) {
      const e = value as Error & { code?: string };
      return { name: e.name, message: e.message, code: e.code, stack: e.stack };
    }
    return value;
  }
}
