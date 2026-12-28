import type { CaptureContext, LightyEvent, LightyOptions, Level, LogEntry, LogLevel, ResolvedOptions, User } from './client.models.js';
import { LEVELS, LOG_LEVELS } from './client.models.js';
import { parseDsn } from './dsn.js';
import { HttpTransport } from './transport.js';

interface Sleep {
  promise: Promise<void>;
  cancel(): void;
}

interface NodeProcessLike {
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  off(event: string, listener: (...args: unknown[]) => void): unknown;
  exit(code?: number): never;
}

/**
 * Collects events in memory and sends them in batches over HTTP - when `maxBatchSize` events are waiting
 * or `flushIntervalMs` after the first one, whichever comes first. Failed sends are kept and retried with
 * backoff (the same eventIds, so the server never counts an event twice). `flush()` sends everything
 * now; in Node the client also flushes before the process exits and reports uncaught errors.
 */
export class LightyClient {
  private static readonly MAX_BACKOFF_MS = 60_000;
  private static readonly MIN_BACKOFF_MS = 1_000;
  private static readonly MAX_MESSAGE = 8_000;
  private static readonly MAX_STACK = 16_000;
  private static readonly MAX_SHORT = 200;
  private static readonly MAX_KEY = 64;
  private static readonly MAX_TAGS = 50;
  private static readonly MAX_EXTRA_JSON = 32_000;
  private static readonly MAX_CAUSE_DEPTH = 3;
  private static readonly MAX_LOG_MESSAGE = 1_000;
  private static readonly MAX_LOG_DATA_JSON = 2_000;
  /** All log lines of one event together. */
  private static readonly MAX_LOGS_JSON = 32_000;
  private static readonly CONSOLE_METHODS: [keyof Console & string, LogLevel][] = [
    ['debug', 'debug'],
    ['log', 'log'],
    ['info', 'info'],
    ['warn', 'warning'],
    ['error', 'error'],
  ];

  private readonly options: ResolvedOptions;
  private readonly transport: HttpTransport;
  private queue: LightyEvent[] = [];
  private sending: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private batchLimit: number;
  private backoffMs = 0;
  private retryAt = 0;
  private closed = false;
  private exiting = false;
  private droppedSinceWarning = 0;
  private readonly scope: { tags: Record<string, string>; user: Record<string, string>; extra: Record<string, unknown> } = {
    tags: {},
    user: {},
    extra: {},
  };
  private readonly listeners: [string, (...args: unknown[]) => void][] = [];
  private logs: LogEntry[] = [];
  private logsJson = 0;
  private readonly consoleOriginals: [string, unknown][] = [];
  private inConsole = false;

  public constructor(options: LightyOptions) {
    const app = String(options.app ?? '').trim();
    if (!app) throw new Error('[lighty] "app" is required: the name of this application, e.g. Lighty.init({ dsn, app: "shop-api" })');
    this.options = {
      dsn: options.dsn,
      app: LightyClient.cut(app, LightyClient.MAX_KEY),
      environment: options.environment ?? '',
      release: options.release ?? '',
      serverName: options.serverName ?? '',
      enabled: options.enabled ?? true,
      maxBatchSize: Math.max(1, options.maxBatchSize ?? 20),
      flushIntervalMs: Math.max(10, options.flushIntervalMs ?? 5_000),
      maxQueueSize: Math.max(1, options.maxQueueSize ?? 1_000),
      requestTimeoutMs: Math.max(100, options.requestTimeoutMs ?? 10_000),
      captureUncaught: options.captureUncaught ?? true,
      exitOnUncaught: options.exitOnUncaught ?? true,
      unhandledRejections: options.unhandledRejections ?? 'warn',
      shutdownTimeoutMs: Math.max(0, options.shutdownTimeoutMs ?? 2_000),
      beforeSend: options.beforeSend ?? null,
      tags: { ...(options.tags ?? {}) },
      extra: { ...(options.extra ?? {}) },
      captureConsole: options.captureConsole ?? true,
      maxLogs: Math.max(0, Math.floor(options.maxLogs ?? 100)),
      debug: options.debug ?? false,
    };
    this.transport = new HttpTransport(parseDsn(options.dsn), this.options.requestTimeoutMs);
    this.batchLimit = this.options.maxBatchSize;
  }

  /** Registers the console recorder and the Node process hooks (beforeExit flush, uncaught exceptions, unhandled rejections). */
  public install(): this {
    if (this.options.enabled && this.options.captureConsole && this.options.maxLogs > 0) this.patchConsole();
    const proc = LightyClient.nodeProcess();
    if (!proc || !this.options.enabled) return this;
    this.listen(proc, 'beforeExit', () => this.onBeforeExit());
    if (this.options.captureUncaught) this.listen(proc, 'uncaughtException', (err) => this.onFatal(err, 'uncaughtException', this.options.exitOnUncaught));
    if (this.options.unhandledRejections !== 'none') {
      this.listen(proc, 'unhandledRejection', (reason) => this.onFatal(reason, 'unhandledRejection', this.options.unhandledRejections === 'strict'));
    }
    return this;
  }

  /** Report an error. Returns the event id. */
  public captureException(error: unknown, context: CaptureContext = {}): string {
    const event = this.baseEvent(context, context.level ?? 'error');
    event.exception = LightyClient.exceptionOf(error);
    const cause = LightyClient.causeChain(error);
    if (cause) event.extra = { ...(event.extra ?? {}), cause };
    return this.enqueue(event);
  }

  /** Report a message (no exception). Returns the event id. */
  public captureMessage(message: string, levelOrContext: Level | CaptureContext = 'info'): string {
    const context = typeof levelOrContext === 'string' ? { level: levelOrContext } : levelOrContext;
    const event = this.baseEvent(context, context.level ?? 'info');
    event.message = LightyClient.cut(String(message), LightyClient.MAX_MESSAGE) || '(empty message)';
    return this.enqueue(event);
  }

  public setTag(key: string, value: string | number | boolean): void {
    this.scope.tags[key] = String(value);
  }

  public setTags(tags: Record<string, string | number | boolean>): void {
    for (const [k, v] of Object.entries(tags)) this.setTag(k, v);
  }

  /** null clears the user. */
  public setUser(user: User | null): void {
    this.scope.user = user ? LightyClient.stringMap(user) : {};
  }

  /** Context sent with every following event (shown as "Context" on the event page). */
  public setExtra(key: string, value: unknown): void {
    this.scope.extra[key] = value;
  }

  public setExtras(extras: Record<string, unknown>): void {
    for (const [k, v] of Object.entries(extras)) this.setExtra(k, v);
  }

  /** A named group of context, e.g. setContext('order', { id, total }); null removes it. */
  public setContext(name: string, context: Record<string, unknown> | null): void {
    if (context === null) delete this.scope.extra[name];
    else this.scope.extra[name] = context;
  }

  /**
   * Add a line to the log sent with the next events - for your own logger (pino/winston hook) or important steps.
   * console.* lines are recorded automatically (captureConsole).
   */
  public addLog(message: string, data?: Record<string, unknown>, level: LogLevel = 'info'): void {
    if (this.options.maxLogs === 0 || this.closed) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LOG_LEVELS.includes(level) ? level : 'info',
      message: LightyClient.cut(String(message), LightyClient.MAX_LOG_MESSAGE),
    };
    if (data && typeof data === 'object' && Object.keys(data).length) {
      const json = LightyClient.json(data);
      entry.data = json.length > LightyClient.MAX_LOG_DATA_JSON ? { truncated: true, preview: json.slice(0, 500) } : LightyClient.safeExtra(data);
    }
    this.logs.push(entry);
    this.logsJson += LightyClient.json(entry).length;
    while (this.logs.length > this.options.maxLogs || (this.logsJson > LightyClient.MAX_LOGS_JSON && this.logs.length > 1)) {
      const dropped = this.logs.shift();
      if (dropped) this.logsJson -= LightyClient.json(dropped).length;
    }
  }

  /** Forget the recorded log lines. */
  public clearLogs(): void {
    this.logs = [];
    this.logsJson = 0;
  }

  /** Events waiting to be sent (for tests and diagnostics). */
  public pendingCount(): number {
    return this.queue.length + (this.sending ? 1 : 0);
  }

  /**
   * Send everything that is waiting. Resolves true when all events reached the server within `timeoutMs`,
   * false otherwise (they stay queued and are retried later, unless the process exits).
   */
  public async flush(timeoutMs = 2_000): Promise<boolean> {
    const ok = await this.sendUntil(Date.now() + timeoutMs);
    // what is left keeps being retried in the background
    if (!ok && this.queue.length > 0 && !this.closed) this.ensureTimer(Math.max(0, this.retryAt - Date.now()));
    return ok;
  }

  private async sendUntil(deadline: number): Promise<boolean> {
    for (;;) {
      if (this.sending) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) return false;
        const wait = LightyClient.sleep(remaining);
        await Promise.race([this.sending, wait.promise]);
        wait.cancel();
        continue;
      }
      if (this.queue.length === 0) return true;
      const remaining = deadline - Date.now();
      if (remaining <= 0) return false;
      if (Date.now() < this.retryAt) {
        const wait = LightyClient.sleep(Math.min(this.retryAt - Date.now(), remaining));
        await wait.promise;
        continue;
      }
      this.sending = this.sendBatch(Math.min(this.options.requestTimeoutMs, remaining)).finally(() => (this.sending = null));
    }
  }

  /** Flush, then stop: removes the process hooks; later captures are ignored. */
  public async close(timeoutMs = 2_000): Promise<boolean> {
    const flushed = await this.flush(timeoutMs);
    this.closed = true;
    this.clearTimer();
    this.restoreConsole();
    const proc = LightyClient.nodeProcess();
    if (proc) for (const [event, listener] of this.listeners) proc.off(event, listener);
    this.listeners.length = 0;
    return flushed;
  }

  // ---------------------------------------------------------------- queueing and sending

  private enqueue(event: LightyEvent): string {
    if (!this.options.enabled || this.closed) return event.eventId;
    const final = this.options.beforeSend ? this.options.beforeSend(event) : event;
    if (!final) return event.eventId;
    this.queue.push(final);
    if (this.queue.length > this.options.maxQueueSize) {
      this.queue.splice(0, this.queue.length - this.options.maxQueueSize);
      this.warnDropped(1, `queue full (maxQueueSize ${this.options.maxQueueSize})`);
    }
    if (this.queue.length >= this.batchLimit && Date.now() >= this.retryAt) void this.pump();
    else this.ensureTimer(Math.max(this.options.flushIntervalMs, this.retryAt - Date.now()));
    return final.eventId;
  }

  /** Background sending: full batches right away, the rest when the timer fires. */
  private pump(): Promise<void> {
    if (this.sending) return this.sending;
    if (this.queue.length === 0) return Promise.resolve();
    if (Date.now() < this.retryAt) {
      this.ensureTimer(this.retryAt - Date.now());
      return Promise.resolve();
    }
    this.sending = this.sendBatch(this.options.requestTimeoutMs).finally(() => {
      this.sending = null;
      if (this.queue.length >= this.batchLimit && Date.now() >= this.retryAt) void this.pump();
      else if (this.queue.length > 0) this.ensureTimer(Math.max(this.options.flushIntervalMs, this.retryAt - Date.now()));
    });
    return this.sending;
  }

  /** Never rejects. */
  private async sendBatch(timeoutMs: number): Promise<void> {
    const batch = this.queue.splice(0, this.batchLimit);
    if (batch.length === 0) return;
    const outcome = await this.transport.send(batch, timeoutMs);
    switch (outcome.kind) {
      case 'sent':
        this.backoffMs = 0;
        this.retryAt = 0;
        this.batchLimit = this.options.maxBatchSize;
        this.log(`sent ${batch.length} event(s)`);
        for (const r of outcome.invalid) {
          console.warn(`[lighty] event ${batch[r.index]?.eventId ?? r.index} rejected as invalid:`, JSON.stringify(r.errors ?? []));
        }
        return;
      case 'retry':
        this.queue.unshift(...batch);
        this.trimQueue();
        this.backoffMs = Math.min(LightyClient.MAX_BACKOFF_MS, Math.max(LightyClient.MIN_BACKOFF_MS, this.backoffMs * 2));
        this.retryAt = Date.now() + this.backoffMs;
        this.log(`send failed (${outcome.reason}), ${batch.length} event(s) kept, retry in ${this.backoffMs} ms`);
        return;
      case 'too-large':
        if (batch.length > 1) {
          this.queue.unshift(...batch);
          this.batchLimit = Math.max(1, Math.floor(batch.length / 2));
          this.log(`batch too large, retrying with ${this.batchLimit} event(s) per request`);
        } else {
          this.warnDropped(1, 'event larger than the server body limit');
        }
        return;
      case 'drop':
        this.warnDropped(batch.length, `server refused them: ${outcome.reason}`);
        return;
    }
  }

  private trimQueue(): void {
    const over = this.queue.length - this.options.maxQueueSize;
    if (over > 0) {
      this.queue.splice(0, over);
      this.warnDropped(over, `queue full (maxQueueSize ${this.options.maxQueueSize})`);
    }
  }

  private ensureTimer(delayMs: number): void {
    if (this.timer || this.closed) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.pump().then(() => {
        if (this.queue.length > 0 && !this.sending) this.ensureTimer(Math.max(this.options.flushIntervalMs, this.retryAt - Date.now()));
      });
    }, Math.max(0, delayMs));
    // the timer alone must not keep a Node process alive; beforeExit flushes what is left
    (this.timer as { unref?: () => void }).unref?.();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  // ---------------------------------------------------------------- process hooks (Node)

  private onBeforeExit(): void {
    if (this.closed || this.exiting || this.pendingCount() === 0) return;
    this.exiting = true;
    void this.flush(this.options.shutdownTimeoutMs).then((ok) => {
      if (!ok && this.queue.length > 0) {
        console.warn(`[lighty] could not send ${this.queue.length} event(s) before exit (shutdownTimeoutMs ${this.options.shutdownTimeoutMs})`);
        this.queue = []; // otherwise beforeExit would fire again and again
      }
      this.exiting = false;
    });
  }

  private onFatal(error: unknown, origin: 'uncaughtException' | 'unhandledRejection', exit: boolean): void {
    this.captureException(error, { level: origin === 'uncaughtException' ? 'fatal' : 'error', tags: { mechanism: origin, handled: 'no' } });
    const print = () => console.error(origin === 'unhandledRejection' ? '[lighty] Unhandled promise rejection:' : '', error);
    if (!exit) {
      print();
      return;
    }
    // like Node's default: print the error and exit with 1 - after the event left the process
    void this.flush(this.options.shutdownTimeoutMs).finally(() => {
      print();
      LightyClient.nodeProcess()?.exit(1);
    });
  }

  // ---------------------------------------------------------------- console recorder

  private patchConsole(): void {
    const target = (globalThis as unknown as { console?: Record<string, unknown> }).console;
    if (!target) return;
    for (const [method, level] of LightyClient.CONSOLE_METHODS) {
      const original = target[method];
      if (typeof original !== 'function') continue;
      this.consoleOriginals.push([method, original]);
      const record = (args: unknown[]) => {
        if (this.inConsole) return;
        this.inConsole = true;
        try {
          const text = args.map((a) => LightyClient.logText(a)).join(' ');
          if (!text.startsWith('[lighty]')) this.addLog(text, undefined, level);
        } catch {
          // recording must never break the app's logging
        } finally {
          this.inConsole = false;
        }
      };
      target[method] = function (this: unknown, ...args: unknown[]) {
        record(args);
        return (original as (...a: unknown[]) => unknown).apply(this, args);
      };
    }
  }

  private restoreConsole(): void {
    const target = (globalThis as unknown as { console?: Record<string, unknown> }).console;
    if (target) for (const [method, original] of this.consoleOriginals) target[method] = original;
    this.consoleOriginals.length = 0;
  }

  private static logText(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`;
    if (value === undefined) return 'undefined';
    if (typeof value === 'object' && value !== null) return LightyClient.cut(LightyClient.json(value), LightyClient.MAX_LOG_MESSAGE);
    return String(value);
  }

  private listen(proc: NodeProcessLike, event: string, listener: (...args: unknown[]) => void): void {
    proc.on(event, listener);
    this.listeners.push([event, listener]);
  }

  // ---------------------------------------------------------------- event building

  private baseEvent(context: CaptureContext, fallbackLevel: Level): LightyEvent {
    const level = LEVELS.includes(context.level as Level) ? (context.level as Level) : fallbackLevel;
    const event: LightyEvent = {
      app: this.options.app,
      eventId: LightyClient.uuid(),
      timestamp: new Date().toISOString(),
      level,
    };
    const o = this.options;
    if (o.environment) event.environment = LightyClient.cut(o.environment, LightyClient.MAX_SHORT);
    if (o.release) event.release = LightyClient.cut(o.release, LightyClient.MAX_SHORT);
    if (o.serverName) event.serverName = LightyClient.cut(o.serverName, LightyClient.MAX_SHORT);
    const tags = LightyClient.stringMap({ ...o.tags, ...this.scope.tags, ...(context.tags ?? {}) });
    if (Object.keys(tags).length) event.tags = tags;
    const user = { ...this.scope.user, ...(context.user ? LightyClient.stringMap(context.user) : {}) };
    if (Object.keys(user).length) event.user = user;
    const extra = { ...o.extra, ...this.scope.extra, ...(context.extra ?? {}) };
    if (Object.keys(extra).length) event.extra = LightyClient.safeExtra(extra);
    if (context.fingerprint?.length) {
      event.fingerprint = context.fingerprint.slice(0, 10).map((f) => LightyClient.cut(String(f), LightyClient.MAX_SHORT)).filter(Boolean);
    }
    if (context.request) event.request = { method: LightyClient.cut(context.request.method ?? '', 16), url: LightyClient.cut(context.request.url ?? '', 2_000) };
    if (this.logs.length) event.logs = this.logs.map((l) => ({ ...l }));
    return event;
  }

  private static exceptionOf(error: unknown): { type: string; value: string; stacktrace: string } {
    if (error instanceof Error) {
      const type = LightyClient.cut(error.name || error.constructor?.name || 'Error', LightyClient.MAX_SHORT);
      return {
        type,
        value: LightyClient.cut(error.message ?? '', LightyClient.MAX_MESSAGE),
        stacktrace: LightyClient.cut(error.stack ?? `${type}: ${error.message}`, LightyClient.MAX_STACK),
      };
    }
    const value = typeof error === 'string' ? error : LightyClient.json(error);
    return { type: 'NonError', value: LightyClient.cut(value, LightyClient.MAX_MESSAGE), stacktrace: '' };
  }

  /** error.cause chain as text (a few levels). */
  private static causeChain(error: unknown): string | null {
    const parts: string[] = [];
    let cause = (error as { cause?: unknown } | null)?.cause;
    for (let depth = 0; cause !== undefined && cause !== null && depth < LightyClient.MAX_CAUSE_DEPTH; depth++) {
      parts.push(cause instanceof Error ? (cause.stack ?? `${cause.name}: ${cause.message}`) : LightyClient.json(cause));
      cause = (cause as { cause?: unknown }).cause;
    }
    return parts.length ? LightyClient.cut(parts.join('\nCaused by: '), LightyClient.MAX_STACK) : null;
  }

  /** Server limits: keys <= 64, values <= 200 characters, at most 50 entries. */
  private static stringMap(input: Record<string, unknown>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined || value === null || !key) continue;
      if (Object.keys(out).length >= LightyClient.MAX_TAGS) break;
      out[LightyClient.cut(key, LightyClient.MAX_KEY)] = LightyClient.cut(String(value), LightyClient.MAX_SHORT);
    }
    return out;
  }

  /** JSON-safe copy (circular refs, BigInt, Errors), capped in size. */
  private static safeExtra(extra: Record<string, unknown>): Record<string, unknown> {
    const json = LightyClient.json(extra);
    if (json.length > LightyClient.MAX_EXTRA_JSON) return { truncated: true, preview: json.slice(0, 2_000) };
    try {
      return JSON.parse(json) as Record<string, unknown>;
    } catch {
      return { unserializable: true };
    }
  }

  private static json(value: unknown): string {
    const seen = new WeakSet<object>();
    try {
      return (
        JSON.stringify(value, (_key, v: unknown) => {
          if (typeof v === 'bigint') return v.toString();
          if (typeof v === 'function' || typeof v === 'symbol') return undefined;
          if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack };
          if (v && typeof v === 'object') {
            if (seen.has(v)) return '[Circular]';
            seen.add(v);
          }
          return v;
        }) ?? String(value)
      );
    } catch {
      return String(value);
    }
  }

  private static cut(s: string, max: number): string {
    return s.length > max ? s.slice(0, max) : s;
  }

  private static uuid(): string {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c?.randomUUID) return c.randomUUID();
    // fallback for old runtimes: RFC 4122 v4 from Math.random
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = (Math.random() * 16) | 0;
      return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  private static sleep(ms: number): Sleep {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const promise = new Promise<void>((resolve) => (timer = setTimeout(resolve, Math.max(0, ms))));
    return { promise, cancel: () => clearTimeout(timer) };
  }

  private static nodeProcess(): NodeProcessLike | null {
    const p = (globalThis as { process?: Partial<NodeProcessLike> }).process;
    return p && typeof p.on === 'function' && typeof p.off === 'function' && typeof p.exit === 'function' ? (p as NodeProcessLike) : null;
  }

  private warnDropped(count: number, reason: string): void {
    this.droppedSinceWarning += count;
    console.warn(`[lighty] dropped ${count} event(s): ${reason} (${this.droppedSinceWarning} so far)`);
  }

  private log(message: string): void {
    if (this.options.debug) console.log(`[lighty] ${message}`);
  }
}
