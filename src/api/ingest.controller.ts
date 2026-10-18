import { Router, type Request } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { EventValidator } from '../ingest/event-validator.ts';
import type { IngestResponse } from '../ingest/ingest.models.ts';
import type { Logger } from '../logging/logger.ts';
import { ProjectInputValidator } from '../projects/project-input.validator.ts';
import type { ProjectKeyVerifier } from '../projects/project-key-verifier.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { IngestJobData } from '../queue/queue.models.ts';
import type { Controller } from './api.models.ts';
import { HttpError } from './http-error.ts';

/**
 * POST /api/projects/:slug/events — error reporting. Validates, puts the event on the ingest queue and
 * answers 202 right away; everything else happens asynchronously in the worker. 503 = retry later.
 */
@injectable()
export class IngestController implements Controller {
  public readonly basePath = '/api';
  private static readonly KEY_HEADER = 'x-project-key';
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.ProjectKeyVerifier) private readonly keys: ProjectKeyVerifier,
    @inject(TYPES.EventValidator) private readonly validator: EventValidator,
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'ingest-api' });
  }

  public router(): Router {
    const r = Router();
    r.post('/projects/:slug/events', async (req, res) => {
      const receivedAt = new Date().toISOString();
      const slug = req.params.slug;
      await this.authorize(slug, req);
      const event = this.validator.parse(req.body, receivedAt);
      const data: IngestJobData = { projectSlug: slug, receivedAt, event };
      let jobId: string | null;
      try {
        // the event id is the job id: a client retrying the same event does not queue it twice
        jobId = await this.queue.send(this.config.queue.ingest, data, event.eventId);
      } catch (err) {
        this.logger.error('cannot enqueue event', { project: slug, eventId: event.eventId, err });
        throw new HttpError(503, 'Queue unavailable, retry later');
      }
      const body: IngestResponse = { eventId: event.eventId, status: jobId ? 'queued' : 'duplicate' };
      res.status(202).json(body);
    });
    return r;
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
