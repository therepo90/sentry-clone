import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { inject, injectable } from 'inversify';
import { createServer, type Server } from 'node:http';
import type { Startable } from '../app/app.models.ts';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';
import type { AdminController } from './admin.controller.ts';
import type { Controller } from './api.models.ts';
import type { AppApiController } from './app-api.controller.ts';
import type { StaticSitesController } from './static-sites.controller.ts';
import type { HealthController } from './health.controller.ts';
import { HttpError } from './http-error.ts';
import type { IngestController } from './ingest.controller.ts';
import type { MetricsController } from './metrics.controller.ts';
import type { RequestLogger } from './request-logger.ts';
import type { SecurityHeaders } from './security-headers.ts';

/** Express app: mounts controllers, maps errors to JSON. */
@injectable()
export class ApiServer implements Startable {
  private server: Server | null = null;
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.RequestLogger) private readonly requestLogger: RequestLogger,
    @inject(TYPES.SecurityHeaders) private readonly securityHeaders: SecurityHeaders,
    @inject(TYPES.IngestController) private readonly ingest: IngestController,
    @inject(TYPES.AdminController) private readonly admin: AdminController,
    @inject(TYPES.AppApiController) private readonly appApi: AppApiController,
    @inject(TYPES.StaticSitesController) private readonly sites: StaticSitesController,
    @inject(TYPES.HealthController) private readonly health: HealthController,
    @inject(TYPES.MetricsController) private readonly metrics: MetricsController,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'api' });
  }

  public async start(): Promise<void> {
    const app = this.createApp();
    const { port, listenHost } = this.config.api;
    this.server = await new Promise<Server>((resolve, reject) => {
      const server = createServer(app).listen({ port, ...(listenHost ? { host: listenHost } : {}) }, () => resolve(server));
      server.once('error', (err: NodeJS.ErrnoException) =>
        reject(err.code === 'EADDRINUSE' ? new Error(`Port ${port} is already in use (another instance or an old container?)`) : err),
      );
    });
    this.logger.info('api listening', { port, host: listenHost || 'all interfaces', app: `${this.config.api.publicUrl}/app/`, landing: `${this.config.api.publicUrl}/` });
  }

  public async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /** The app without a port (tests put it on a random one). */
  public createApp(): Express {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', this.config.api.trustProxyHops);
    app.use(this.securityHeaders.middleware());
    app.use(this.requestLogger.middleware());
    app.use(express.json({ limit: this.config.api.bodyLimit }));

    // order matters: ingest (project key) before admin (API_SECRET), both under /api; the app's JSON before the
    // app's index.html fallback; the static sites last
    const controllers: Controller[] = [this.health, this.metrics, this.ingest, this.admin, this.appApi, this.sites];
    for (const c of controllers) app.use(c.basePath, c.router());

    app.use((_req: Request, _res: Response, next: NextFunction) => next(new HttpError(404, 'Not found')));
    // Express 5 forwards rejected async handlers here.
    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => this.handleError(err, res));
    return app;
  }

  private handleError(err: unknown, res: Response): void {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
      return;
    }
    const type = (err as { type?: string })?.type;
    if (type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON body' });
      return;
    }
    if (type === 'entity.too.large') {
      res.status(413).json({ error: `Body larger than API_BODY_LIMIT (${this.config.api.bodyLimit})` });
      return;
    }
    this.logger.error('unhandled api error', { err });
    res.status(500).json({ error: 'Internal server error' });
  }
}
