/**
 * LightyErrors client example: configure the DSN, report a handled error, a message and (with --crash)
 * an uncaught exception.
 *   LIGHTY_DSN=https://<key>@localhost:3000/example node --import tsx client/example/example.ts [--crash]
 * or simply: ./scripts/example.sh   (creates the "example" project and passes its DSN)
 */
import { Lighty } from '../src/index.ts';

const dsn = process.env.LIGHTY_DSN;
if (!dsn) {
  console.error('Set LIGHTY_DSN (the DSN from the project page of the dashboard), or run ./scripts/example.sh');
  process.exit(1);
}

Lighty.init({
  dsn,
  app: 'example-shop',
  environment: 'example',
  release: 'example@1.0.0',
  maxBatchSize: 10, // send when 10 events are waiting...
  flushIntervalMs: 3_000, // ...or 3 s after the first one
  debug: true,
  // context on every event (Sentry's "extra"): shown under "Context" on the event page
  extra: { region: 'eu-central' },
});
Lighty.setUser({ id: '42', email: 'jan@example.com' });
Lighty.setTag('component', 'checkout');
// a named group of context for the following events
Lighty.setContext('session', { cartsOpened: 2, currency: 'PLN', abTest: 'new-checkout' });

interface Cart {
  items: { price: number; qty: number }[];
}

function loadCart(json: string): Cart {
  return JSON.parse(json) as Cart;
}

function cartTotal(cart: Cart): number {
  // bug on purpose: items may be null
  return cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);
}

function checkout(json: string): number {
  return cartTotal(loadCart(json));
}

// 1) a handled error, twice -> one issue with 2 events (and one e-mail)
// console.* lines (and Lighty.addLog for your own logger) are recorded and sent with the event as its log
for (const cartId of ['c-1001', 'c-1002']) {
  console.info(`checkout started for cart ${cartId}`);
  Lighty.addLog('cart loaded from the session store', { cartId, source: 'redis' }, 'debug');
  try {
    checkout('{"items": null}');
  } catch (err) {
    console.warn(`checkout of ${cartId} failed, showing the error page`);
    // what THIS event is about: shown under "Context" on the event page
    const eventId = Lighty.captureException(err, {
      tags: { step: 'total' },
      extra: { cartId, cart: { items: null }, paymentMethod: 'card', attempt: 1 },
      request: { method: 'POST', url: '/api/checkout' },
    });
    console.log(`captured ${(err as Error).message} -> ${eventId}`);
  }
}

// 2) an error with a cause
try {
  try {
    loadCart('{broken');
  } catch (cause) {
    throw new Error('Cannot restore the saved cart', { cause });
  }
} catch (err) {
  Lighty.captureException(err, { level: 'warning' });
}

// 3) a plain message
Lighty.captureMessage('Example checkout run finished', 'info');

// nothing has been sent yet (fewer than maxBatchSize, flushIntervalMs not over) - flush sends it now
const sent = await Lighty.flush(2_000);
console.log(`flush(2000) -> ${sent ? 'all events delivered' : 'NOT delivered (server down?)'}`);

if (process.argv.includes('--crash')) {
  // 4) an uncaught exception: the client reports it, flushes, prints it and exits with code 1 (like Node does)
  setTimeout(() => {
    checkout('{"items": null, "crash": true}');
  }, 10);
} else {
  await Lighty.close(2_000);
  process.exit(sent ? 0 : 1);
}
