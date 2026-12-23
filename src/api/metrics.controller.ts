import { Router } from 'express';
import { inject, injectable } from 'inversify';
import { freemem, totalmem } from 'node:os';
import { TYPES } from '../di/types.ts';
import type { QueueService } from '../queue/queue-service.ts';
import type { Controller, MetricsResponse } from './api.models.ts';
import type { AuthGuard } from './auth-guard.ts';
import type { RateLimits } from './rate-limits.ts';

/** GET /metrics — memory of the process and jobs per queue/state. For users of the app and Bearer API_SECRET. */
@injectable()
export class MetricsController implements Controller {
  public readonly basePath = '/metrics';
  private static readonly MB = 1024 * 1024;

  public constructor(
    @inject(TYPES.QueueService) private readonly queue: QueueService,
    @inject(TYPES.AuthGuard) private readonly guard: AuthGuard,
    @inject(TYPES.RateLimits) private readonly limits: RateLimits,
  ) {}

  public router(): Router {
    const r = Router();
    r.use(this.limits.failedLogins(), this.guard.appOrBearer());
    r.get('/', async (_req, res) => res.json(await this.collect()));
    return r;
  }

  private async collect(): Promise<MetricsResponse> {
    const mb = (bytes: number) => Math.round((bytes / MetricsController.MB) * 10) / 10;
    const m = process.memoryUsage();
    const total = totalmem();
    const free = freemem();
    let queues: MetricsResponse['queues'] = null;
    try {
      queues = {};
      for (const c of await this.queue.stateCounts()) (queues[c.queue] ??= {})[c.state] = c.count;
    } catch {
      queues = null;
    }
    return {
      timestamp: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      pid: process.pid,
      node: process.version,
      memory: {
        rss: mb(m.rss),
        heapUsed: mb(m.heapUsed),
        heapTotal: mb(m.heapTotal),
        external: mb(m.external),
        maxRss: mb(process.resourceUsage().maxRSS * 1024), // maxRSS is in kilobytes
      },
      system: { totalMb: mb(total), freeMb: mb(free), usedPercent: Math.round(((total - free) / total) * 1000) / 10 },
      queues,
    };
  }
}
