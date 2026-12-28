# lighty-errors-client

Error reporting client for LightyErrors - lightweight, self-hosted error tracking - with a
Sentry-like API. No dependencies: it sends JSON over HTTP with `fetch` (Node 18+; works in browsers too, without the
process hooks).

```bash
npm i lighty-errors-client
```

```ts
import { Lighty } from 'lighty-errors-client';

Lighty.init({
  dsn: 'https://<project-key>@errors.example.com/<project>', // project settings in the app
  app: 'shop-api', // required: many apps can share a project, the issues are filtered by it
  environment: 'production',
  release: 'shop@1.4.2',
  extra: { region: 'eu-central' }, // context on every event
});

Lighty.setContext('order', { id: order.id, total: order.total }); // context for the following events
try {
  doSomething();
} catch (err) {
  // extra = what THIS event is about; shown under "Context" on the event page
  Lighty.captureException(err, { tags: { feature: 'checkout' }, extra: { orderId, input } });
}
Lighty.captureMessage('Payment provider slow', 'warning');

await Lighty.flush(2000); // e.g. at the end of a script / lambda
```

## Context ("extra")
Any JSON fields describing what an event is about. Three places, merged in this order (later wins):
`init({ extra })` → `setExtra(key, value)` / `setExtras({...})` / `setContext(name, {...} | null)` →
`captureException(err, { extra })`. Shown on the event page under **Context**, field by field.

## Log
Every `console.debug/log/info/warn/error` line is recorded (`captureConsole`, default on) and the last
`maxLogs` (100) lines go with each event - the app shows them under **Log**, like Sentry's breadcrumbs.
Feed your own logger with `Lighty.addLog(message, data?, level?)` (levels `debug`, `log`, `info`, `warning`, `error`),
e.g. from a pino/winston hook. At most ~32 KB of log per event; the oldest lines go first.

## How sending works
- Events are collected in memory and sent in one request (`POST /api/projects/<project>/events/batch`) when
  **`maxBatchSize`** (20) are waiting or **`flushIntervalMs`** (5 s) after the first one — whichever comes first.
- Network errors, timeouts, 429 and 5xx: the events are kept and retried with backoff (1 s … 60 s). Every event has
  an `eventId`, so a retry never counts an event twice. 413: the batch is split. Other 4xx: dropped with a warning.
- At most **`maxQueueSize`** (1000) events wait; the oldest are dropped beyond.
- **`flush(timeoutMs)`** sends everything now and resolves `true` when all of it reached the server.
- **`close(timeoutMs)`** flushes and shuts the client down — call it in your graceful shutdown (SIGTERM handler).

## Node process hooks (installed by `init`)
- **before exit**: when the event loop empties with events still waiting, they are flushed (up to `shutdownTimeoutMs`, 2 s).
- **uncaught exception** (`captureUncaught`, default on): reported as `fatal`, flushed, printed, then `exit(1)` —
  like Node's default (`exitOnUncaught: false` keeps the process alive; only do that if you know why).
- **unhandled rejection** (`unhandledRejections`): `'warn'` (default, like Sentry) reports and keeps running,
  `'strict'` reports and exits, `'none'` does not listen.
- Note: `process.exit()` called by your own code skips async work — `await Lighty.flush()` before it.

## API
`Lighty.init(options)`, `captureException(error, context?)`, `captureMessage(message, level | context?)`, `setTag`,
`setTags`, `setUser(user | null)`, `setExtra`, `setExtras`, `setContext`, `addLog`, `flush(timeoutMs?)`,
`close(timeoutMs?)`, `getClient()`. Also exported: `LightyClient`, `parseDsn`, and the same functions one by one
(`import { captureException } from 'lighty-errors-client'`).

`context`: `{ level, tags, extra, user, fingerprint, request: { method, url } }`.
Options: `dsn` and `app` (both required), `environment`, `release`, `serverName`, `enabled`, `maxBatchSize`, `flushIntervalMs`, `maxQueueSize`,
`requestTimeoutMs`, `captureUncaught`, `exitOnUncaught`, `unhandledRejections`, `shutdownTimeoutMs`, `beforeSend`,
`tags`, `extra`, `captureConsole`, `maxLogs`, `debug`.

## Where to get a DSN
In the LightyErrors app: create a project ("New project"), then copy the DSN from the project's settings
("Connect an app"). It looks like `https://<project-key>@errors.example.com/<project>`.

## License
MIT
