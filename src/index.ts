import { Bootstrap } from './app/bootstrap.ts';
import { TYPES } from './di/types.ts';

/**
 * The single entry point: HTTP API (ingest, admin, dashboard) + the queue workers (ingest, notify) in one process.
 * node dist/src/index.js (dev: npm run dev)
 */
await new Bootstrap(TYPES.SentryApplication).run(process.env);
