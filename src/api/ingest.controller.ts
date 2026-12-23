import { Router, type Request } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventValidator } from '../ingest/event-validator.ts';
import type { BatchItemResult, BatchResponse, IngestResponse, IngestStatus } from '../ingest/ingest.models.ts';
import type { ReportedEvent } from '../issues/issues.models.ts';
import type { Logger } from '../logging/logger.ts';
import { ProjectInputValidator } from '../projects/project-input.validator.ts';
import type { ProjectKeyVerifier } from '../projects/project-key-verifier.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { IngestJobData } from '../queue/queue.models.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';
import type { RateLimits } from './rate-limits.ts';

/**
 * Error reporting. Validates, puts events on the ingest queue and answers 202 right away; everything else
 * happens asynchronously in the worker. 503 = nothing lost, retry later (same eventIds -> no duplicates).
 *   POST /api/projects/:slug/events         one event
 *   POST /api/projects/:slug/events/batch   { events: [...] } (the client library sends these)
 */
@injectable()
export class IngestController implements Controller {
  public readonly basePath = '/api';
  public static readonly KEY_HEADER = 'x-project-key';
  private static readonly PREFLIGHT_MAX_AGE_SEC = 86_400;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectKeyVerifier) private readonly keys: ProjectKeyVerifier,
    @inject(TYPES.EventValidator) private readonly validator: EventValidator,
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.RateLimits) private readonly limits: RateLimits,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'ingest-api' });
  }

  public router(): Router {
    const r = Router();
    // Browsers report from other origins; the project key is meant to be public (like a Sentry DSN).
    r.use('/projects/:slug/events', (req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', `Content-Type, ${IngestController.KEY_HEADER}`);
      res.setHeader('Access-Control-Max-Age', String(IngestController.PREFLIGHT_MAX_AGE_SEC));
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
    // after the CORS headers, so a browser can read the 429
    r.use('/projects/:slug/events', this.limits.ingest());

    r.post('/projects/:slug/events', async (req, res) => {
      const receivedAt = new Date().toISOString();
      const slug = req.params.slug;
      await this.authorize(slug, req);
      const event = this.validator.parse(req.body, receivedAt);
      const body: IngestResponse = { eventId: event.eventId, status: await this.enqueue(slug, receivedAt, event) };
      res.status(202).json(body);
    });

    r.post('/projects/:slug/events/batch', async (req, res) => {
      const receivedAt = new Date().toISOString();
      const slug = req.params.slug;
      await this.authorize(slug, req);
      const events: unknown = (req.body as { events?: unknown } | undefined)?.events;
      if (!Array.isArray(events) || events.length === 0) throw new HttpError(400, 'Body must be { "events": [ ... ] } with at least one event');
      if (events.length > this.config.api.maxBatchEvents) {
        throw new HttpError(413, `At most ${this.config.api.maxBatchEvents} events per batch (INGEST_MAX_BATCH)`);
      }
      const results: BatchItemResult[] = [];
      // sequential on purpose: a failure stops the batch with 503 and the client resends all of it
      for (const [index, raw] of events.entries()) {
        const check = this.validator.check(raw, receivedAt);
        if (!check.ok) results.push({ index, status: 'invalid', errors: check.errors });
        else results.push({ index, eventId: check.event.eventId, status: await this.enqueue(slug, receivedAt, check.event) });
      }
      const invalid = results.filter((x) => x.status === 'invalid').length;
      const body: BatchResponse = { accepted: results.length - invalid, invalid, results };
      res.status(202).json(body);
    });

    return r;
  }

  /** The event id is the job id: a client retrying the same event does not queue it twice. */
  private async enqueue(projectSlug: string, receivedAt: string, event: ReportedEvent): Promise<IngestStatus> {
    const data: IngestJobData = { projectSlug, receivedAt, event };
    try {
      return (await this.queue.send(this.config.queue.ingest, data, event.eventId)) ? 'queued' : 'duplicate';
    } catch (err) {
      this.logger.error('cannot enqueue event', { project: projectSlug, eventId: event.eventId, err });
      throw new HttpError(503, 'Queue unavailable, retry later');
    }
  }

  private async authorize(slug: string, req: Request): Promise<void> {
    const key = IngestController.projectKey(req);
    let ok = false;
    if (key && ProjectInputValidator.isSlug(slug)) {
      try {
        ok = await this.keys.verify(slug, key);
      } catch (err) {
        this.logger.error('cannot verify project key', { project: slug, err });
        throw new HttpError(503, 'Storage unavailable, retry later');
      }
    }
    // same answer for unknown project and wrong key: do not reveal which projects exist
    if (!ok) throw new HttpError(401, `Unknown project or invalid key: send the project key in ${IngestController.KEY_HEADER}`);
  }

  private static projectKey(req: Request): string {
    const header = req.headers[IngestController.KEY_HEADER];
    if (typeof header === 'string' && header.trim()) return header.trim();
    const [scheme, value = ''] = (req.headers.authorization ?? '').split(' ', 2);
    return scheme?.toLowerCase() === 'bearer' ? value.trim() : '';
  }
}
