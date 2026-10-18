/**
 * Demo HTTP API that uses the LightyErrors client the way a real service would: every request handler error
 * goes through Lighty.captureException together with the request, a tag and the user - so the app shows
 * the full stack trace (nested calls, an error `cause`) next to the request that failed.
 *
 *   LIGHTY_DSN=https://<key>@localhost:3000/demo-api node --import tsx client/example/demo-api.ts
 *   curl localhost:4005/orders/42          -> 500, TypeError deep in the order code (reported)
 *   curl -X POST localhost:4005/payments   -> 502, PaymentError with a cause (reported)
 *   curl localhost:4005/users/7            -> 200
 *   curl -X POST localhost:4005/shutdown   -> flushes the client and exits
 * ./scripts/example.sh starts it and calls these for you.
 */
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { Lighty } from '../src/index.ts';

const dsn = process.env.LIGHTY_DSN;
if (!dsn) {
  console.error('Set LIGHTY_DSN (the DSN from the project page of the app), or run ./scripts/example.sh');
  process.exit(1);
}
const port = Number(process.env.DEMO_PORT ?? 4005);

Lighty.init({
  dsn,
  environment: 'demo',
  release: 'demo-api@1.0.0',
  serverName: 'demo-api',
  flushIntervalMs: 2_000,
  debug: true,
  extra: { service: 'demo-api', port },
});

// ---------------------------------------------------------------- "business code" with real bugs

interface OrderLine {
  sku: string;
  price: number;
  qty: number;
}

interface Order {
  id: string;
  lines: OrderLine[] | null;
  discount?: { percent: number };
}

class PaymentError extends Error {
  public constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'PaymentError';
  }
}

function loadOrder(id: string): Order {
  // order 42 was saved without lines - the bug the demo reports
  return id === '42' ? { id, lines: null } : { id, lines: [{ sku: 'TORCH-1', price: 19.9, qty: 2 }], discount: { percent: 10 } };
}

function lineTotal(order: Order): number {
  return order.lines!.reduce((sum, l) => sum + l.price * l.qty, 0);
}

function orderTotal(order: Order): number {
  const gross = lineTotal(order);
  return gross - (gross * (order.discount?.percent ?? 0)) / 100;
}

async function callGateway(amount: number): Promise<never> {
  Lighty.addLog('calling the payment gateway', { gateway: 'demo-pay', amount, timeoutMs: 3000 });
  await new Promise((r) => setTimeout(r, 20));
  throw new Error(`gateway timeout after 3000 ms (amount ${amount})`);
}

async function chargeCard(amount: number): Promise<void> {
  try {
    await callGateway(amount);
  } catch (cause) {
    throw new PaymentError('Card could not be charged', { cause });
  }
}

// ---------------------------------------------------------------- routing + the error handler

type Handler = (req: IncomingMessage, params: string[]) => Promise<{ status: number; body: unknown }>;

const routes: [method: string, pattern: RegExp, name: string, handler: Handler][] = [
  ['GET', /^\/orders\/([\w-]+)$/, 'orders.show', async (_req, [id]) => ({ status: 200, body: { id, total: orderTotal(loadOrder(id!)) } })],
  ['POST', /^\/payments$/, 'payments.create', async () => {
    await chargeCard(39.8);
    return { status: 201, body: { ok: true } };
  }],
  ['GET', /^\/users\/(\d+)$/, 'users.show', async (_req, [id]) => ({ status: 200, body: { id, name: 'Jan' } })],
];

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://demo');
  if (req.method === 'POST' && url.pathname === '/shutdown') {
    send(res, 200, { bye: true });
    await shutdown('POST /shutdown');
    return;
  }
  const route = routes.find(([m, p]) => m === req.method && p.test(url.pathname));
  if (!route) return send(res, 404, { error: 'Not found' });
  const [, pattern, name, handler] = route;
  console.info(`${req.method} ${url.pathname} (route ${name}, user ${String(req.headers['x-user-id'] ?? 'anonymous')})`);
  try {
    const { status, body } = await handler(req, url.pathname.match(pattern)!.slice(1));
    send(res, status, body);
  } catch (err) {
    // the one place that reports errors: request, route and user travel with the stack trace
    const eventId = Lighty.captureException(err, {
      tags: { route: name },
      request: { method: req.method ?? 'GET', url: `http://localhost:${port}${req.url ?? ''}` },
      user: { id: String(req.headers['x-user-id'] ?? 'anonymous') },
      extra: { route: name, params: url.pathname.match(pattern)!.slice(1), query: Object.fromEntries(url.searchParams) },
    });
    const status = err instanceof PaymentError ? 502 : 500;
    console.log(`${req.method} ${url.pathname} -> ${status}, reported as ${eventId}`);
    send(res, status, { error: 'Internal error', eventId });
  }
});

async function shutdown(reason: string): Promise<void> {
  console.log(`shutting down (${reason}), flushing events...`);
  server.close();
  const sent = await Lighty.close(3_000);
  console.log(sent ? 'all events delivered' : 'some events were NOT delivered');
  process.exit(sent ? 0 : 1);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

server.listen(port, () => console.log(`demo API on http://localhost:${port} (GET /orders/42, POST /payments, GET /users/7, POST /shutdown)`));
