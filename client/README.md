# lighty-errors-client

Client for LightyErrors with a Sentry-like API. No dependencies — it sends JSON over HTTP with `fetch`
(Node 18+; works in browsers too, without the process hooks).

```ts
import * as Lighty from 'lighty-errors-client';

Lighty.init({
  dsn: 'https://<project-key>@errors.example.com/<project>', // project page in the dashboard
  environment: 'production',
  release: 'shop@1.4.2',
});

try {
  doSomething();
} catch (err) {
  Lighty.captureException(err, { tags: { feature: 'checkout' }, extra: { orderId } });
}
Lighty.captureMessage('Payment provider slow', 'warning');

await Lighty.flush(2000); // e.g. at the end of a script / lambda
```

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
`init(options)`, `captureException(error, context?)`, `captureMessage(message, level | context?)`, `setTag`, `setTags`,
`setUser(user | null)`, `setExtra`, `flush(timeoutMs?)`, `close(timeoutMs?)`, `getClient()`, `LightyClient`, `parseDsn`.

`context`: `{ level, tags, extra, user, fingerprint, request: { method, url } }`.
Options: `dsn`, `environment`, `release`, `serverName`, `enabled`, `maxBatchSize`, `flushIntervalMs`, `maxQueueSize`,
`requestTimeoutMs`, `captureUncaught`, `exitOnUncaught`, `unhandledRejections`, `shutdownTimeoutMs`, `beforeSend`,
`tags`, `debug`.

## Example
`../scripts/example.sh` (from the repo root) creates an `example` project and runs [example/example.ts](example/example.ts):
handled errors, an error with a `cause`, a message, `flush`, and with `--crash` an uncaught exception.
