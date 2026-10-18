/**
 * A tiny "order worker" that reports its errors with the published npm package - plain Node, no TypeScript, no build:
 *   npm install
 *   LIGHTY_DSN=https://<key>@lighty.example.com/<project> node app.mjs [--crash]
 * or from the repo root: ./scripts/example-external.sh (creates the project and passes its DSN).
 */
import { Lighty } from 'lighty-errors-client';

const dsn = process.env.LIGHTY_DSN;
if (!dsn) {
  console.error('Set LIGHTY_DSN (project settings in the LightyErrors app), or run ./scripts/example-external.sh');
  process.exit(1);
}

Lighty.init({
  dsn,
  environment: process.env.LIGHTY_ENV ?? 'example-external',
  release: 'order-worker@2.0.0',
  serverName: 'worker-1',
  // context on every event - shown as "Context" on the event page
  extra: { service: 'order-worker', source: 'npm package lighty-errors-client' },
});
Lighty.setTag('queue', 'orders');

// ---------------------------------------------------------------- "business code" with a real bug

class OrderError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'OrderError';
  }
}

function parsePayload(raw) {
  return JSON.parse(raw);
}

function priceOf(order) {
  // bug on purpose: a gift order has no lines
  return order.lines.map((l) => l.price * l.qty).reduce((a, b) => a + b, 0);
}

function processOrder(raw) {
  const order = parsePayload(raw);
  Lighty.setContext('order', { id: order.id, customer: order.customer, lines: order.lines?.length ?? null });
  console.info(`processing order ${order.id}`);
  const total = priceOf(order);
  console.info(`order ${order.id}: total ${total.toFixed(2)} PLN`);
  return total;
}

// ---------------------------------------------------------------- the worker loop

const jobs = [
  '{"id":"o-100","customer":"c-7","lines":[{"sku":"TORCH-1","price":19.9,"qty":2}]}',
  '{"id":"o-101","customer":"c-9","gift":true}', // -> TypeError in priceOf
  '{"id":"o-102","customer":"c-9","gift":true}', // same bug again -> same issue, counted, no 2nd e-mail
  '{"id":"o-103", broken json', // -> OrderError with a SyntaxError cause
];

console.log('order worker started');
// your own logger can feed the event log too (e.g. from a pino / winston hook)
Lighty.addLog('connected to the order queue', { queue: 'orders', prefetch: 10 }, 'debug');

for (const [n, raw] of jobs.entries()) {
  Lighty.setContext('order', null); // set again once the payload is parsed
  try {
    processOrder(raw);
  } catch (err) {
    console.warn(`job ${n + 1} failed: ${err.message}`);
    const error = err instanceof SyntaxError ? new OrderError('Order payload is not valid JSON', { cause: err }) : err;
    // extra = what THIS event is about
    const eventId = Lighty.captureException(error, { extra: { job: n + 1, payload: raw, attempt: 1 }, tags: { step: 'price' } });
    console.log(`reported -> event ${eventId}`);
  }
}

Lighty.captureMessage('Order worker finished a batch', { level: 'info', extra: { jobs: jobs.length } });

const delivered = await Lighty.flush(5_000);
console.log(delivered ? 'flush: all events delivered' : 'flush: NOT delivered (wrong DSN? server down?)');

if (process.argv.includes('--crash')) {
  // an uncaught exception: reported as fatal, flushed, printed, exit code 1 - like Node does
  setTimeout(() => processOrder('{"id":"o-999","customer":"c-1"}'), 10);
} else {
  await Lighty.close(2_000);
  process.exit(delivered ? 0 : 1);
}
