import { Router } from 'express';
import { inject, injectable } from 'inversify';
import { TYPES } from '../di/types.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { CouchClient } from '../storage/couch-client.ts';
import type { Controller, HealthResponse } from './api.models.ts';

/** GET /health — Postgres (pg-boss) + CouchDB. 503 when one is down. Open (used by scripts and Docker/Caprover). */
@injectable()
export class HealthController implements Controller {
  public readonly basePath = '/health';

  public constructor(
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.CouchClient) private readonly couch: CouchClient,
  ) {}

  public router(): Router {
    const r = Router();
    r.get('/', async (_req, res) => {
      const [postgres, couchdb] = await Promise.all([this.queue.ping(), this.couch.ping()]);
      const body: HealthResponse = { ok: postgres && couchdb, postgres, couchdb };
      res.status(body.ok ? 200 : 503).json(body);
    });
    return r;
  }
}
