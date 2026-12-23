import { Container } from 'inversify';
import { AdminController } from '../api/admin.controller.ts';
import { ApiServer } from '../api/api-server.ts';
import { AuthGuard } from '../api/auth-guard.ts';
import { AppApiController } from '../api/app-api.controller.ts';
import { StaticSitesController } from '../api/static-sites.controller.ts';
import { HealthController } from '../api/health.controller.ts';
import { IngestController } from '../api/ingest.controller.ts';
import { MetricsController } from '../api/metrics.controller.ts';
import { RateLimits } from '../api/rate-limits.ts';
import { RequestLogger } from '../api/request-logger.ts';
import { SecurityHeaders } from '../api/security-headers.ts';
import { LightyApplication } from '../app/lighty-application.ts';
import type { AppConfig } from '../config/config.models.ts';
import { DashboardService } from '../dashboard/dashboard-service.ts';
import { StackParser } from '../dashboard/stack-parser.ts';
import { EventValidator } from '../ingest/event-validator.ts';
import { IngestProcessor } from '../ingest/ingest-processor.ts';
import { EventRepository } from '../issues/event-repository.ts';
import { Fingerprinter } from '../issues/fingerprinter.ts';
import { IssueRepository } from '../issues/issue-repository.ts';
import { Logger } from '../logging/logger.ts';
import { IssueMailComposer } from '../notify/issue-mail.composer.ts';
import { MailInputValidator } from '../notify/mail-input.validator.ts';
import { MailSettingsService } from '../notify/mail-settings.service.ts';
import { MailerPool } from '../notify/mailer-pool.ts';
import { NotificationProcessor } from '../notify/notification-processor.ts';
import { QueueWorkers } from '../notify/queue-workers.ts';
import { ProjectInputValidator } from '../projects/project-input.validator.ts';
import { ProjectKeyVerifier } from '../projects/project-key-verifier.ts';
import { ProjectRepository } from '../projects/project-repository.ts';
import { ProjectService } from '../projects/project-service.ts';
import { QueueService } from '../queue/queue-service.ts';
import { CouchClient } from '../storage/couch-client.ts';
import { TYPES } from './types.ts';

/** Composition root: every service is a singleton. Constructors have no side effects. */
export class ContainerBuilder {
  public static build(config: AppConfig): Container {
    const c = new Container({ defaultScope: 'Singleton' });

    c.bind<AppConfig>(TYPES.Config).toConstantValue(config);
    c.bind<Logger>(TYPES.Logger).toConstantValue(new Logger(config.logLevel, { app: 'lighty-errors' }));

    c.bind<CouchClient>(TYPES.CouchClient).to(CouchClient);
    c.bind<QueueService>(TYPES.QueueService).to(QueueService);

    c.bind<ProjectRepository>(TYPES.ProjectRepository).to(ProjectRepository);
    c.bind<ProjectKeyVerifier>(TYPES.ProjectKeyVerifier).to(ProjectKeyVerifier);
    c.bind<ProjectInputValidator>(TYPES.ProjectInputValidator).to(ProjectInputValidator);
    c.bind<ProjectService>(TYPES.ProjectService).to(ProjectService);
    c.bind<IssueRepository>(TYPES.IssueRepository).to(IssueRepository);
    c.bind<EventRepository>(TYPES.EventRepository).to(EventRepository);
    c.bind<Fingerprinter>(TYPES.Fingerprinter).to(Fingerprinter);

    c.bind<EventValidator>(TYPES.EventValidator).to(EventValidator);
    c.bind<IngestProcessor>(TYPES.IngestProcessor).to(IngestProcessor);
    c.bind<MailerPool>(TYPES.MailerPool).to(MailerPool);
    c.bind<MailInputValidator>(TYPES.MailInputValidator).to(MailInputValidator);
    c.bind<MailSettingsService>(TYPES.MailSettingsService).to(MailSettingsService);
    c.bind<IssueMailComposer>(TYPES.IssueMailComposer).to(IssueMailComposer);
    c.bind<NotificationProcessor>(TYPES.NotificationProcessor).to(NotificationProcessor);
    c.bind<QueueWorkers>(TYPES.QueueWorkers).to(QueueWorkers);

    c.bind<DashboardService>(TYPES.DashboardService).to(DashboardService);
    c.bind<StackParser>(TYPES.StackParser).to(StackParser);
    c.bind<AuthGuard>(TYPES.AuthGuard).to(AuthGuard);
    c.bind<RequestLogger>(TYPES.RequestLogger).to(RequestLogger);
    c.bind<RateLimits>(TYPES.RateLimits).to(RateLimits);
    c.bind<SecurityHeaders>(TYPES.SecurityHeaders).to(SecurityHeaders);
    c.bind<IngestController>(TYPES.IngestController).to(IngestController);
    c.bind<AdminController>(TYPES.AdminController).to(AdminController);
    c.bind<AppApiController>(TYPES.AppApiController).to(AppApiController);
    c.bind<StaticSitesController>(TYPES.StaticSitesController).to(StaticSitesController);
    c.bind<HealthController>(TYPES.HealthController).to(HealthController);
    c.bind<MetricsController>(TYPES.MetricsController).to(MetricsController);
    c.bind<ApiServer>(TYPES.ApiServer).to(ApiServer);

    c.bind<LightyApplication>(TYPES.LightyApplication).to(LightyApplication);
    return c;
  }
}
