import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '../config/config.models.ts';
import { TYPES } from '../di/types.ts';
import type { Logger } from '../logging/logger.ts';

/** Express middleware: one log line per request (method, path, status, duration) so you can see the API working. */
@injectable()
export class RequestLogger {
  private readonly logger: Logger;

  public constructor(
    @inject(TYPES.Config) private readonly config: AppConfig,
    @inject(TYPES.Logger) logger: Logger,
  ) {
    this.logger = logger.child({ component: 'http' });
  }

  public middleware(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      const { enabled, skipPaths } = this.config.api.requestLog;
      if (!enabled || skipPaths.some((p) => req.path === p || req.path.startsWith(`${p}/`))) return next();
      const started = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        const fields = { method: req.method, path: req.originalUrl, status: res.statusCode, ms: Math.round(ms * 10) / 10 };
        if (res.statusCode >= 500) this.logger.error('http', fields);
        else if (res.statusCode >= 400) this.logger.warn('http', fields);
        else this.logger.info('http', fields);
      });
      next();
    };
  }
}
