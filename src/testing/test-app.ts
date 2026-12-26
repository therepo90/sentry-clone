import 'reflect-metadata';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ApiServer } from '../api/api-server.ts';
import { ConfigLoader } from '../config/config-loader.ts';
import { ContainerBuilder } from '../di/container.ts';
import { TYPES } from '../di/types.ts';
import type { ProjectView } from '../projects/projects.models.ts';
import { FakeCouchClient } from './fake-couch-client.ts';
import { FakeQueueService } from './fake-queue-service.ts';

/** The real HTTP API (real container, controllers and middleware) on a random port, with fake storage and queue. */
export class TestApp {
  public static readonly SECRET = 'a-test-secret-that-is-long-enough';
  public static readonly PASSWORD = 'test-password';
  public readonly couch = new FakeCouchClient();
  public readonly queue = new FakeQueueService();
  private server: Server | null = null;
  private baseUrl = '';

  public constructor(private readonly env: Record<string, string> = {}) {}

  public async start(): Promise<this> {
    const config = new ConfigLoader({
      API_SECRET: TestApp.SECRET,
      DASHBOARD_PASSWORD: TestApp.PASSWORD,
      LOG_LEVEL: 'error',
      API_LOG_REQUESTS: 'false',
      WEB_DIST_DIR: 'missing-web-dist',
      LANDING_DIST_DIR: 'missing-landing-dist',
      ...this.env,
    }).load();
    const container = ContainerBuilder.build(config);
    container.rebindSync(TYPES.CouchClient).toConstantValue(this.couch);
    container.rebindSync(TYPES.QueueService).toConstantValue(this.queue);
    this.server = createServer(container.get<ApiServer>(TYPES.ApiServer).createApp());
    this.server.listen(0, '127.0.0.1');
    await once(this.server, 'listening');
    this.baseUrl = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  public async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }

  public get(path: string, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(this.baseUrl + path, { headers, redirect: 'manual' });
  }

  public post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(this.baseUrl + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  public delete(path: string, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(this.baseUrl + path, { method: 'DELETE', headers });
  }

  public login(password: string = TestApp.PASSWORD, headers: Record<string, string> = {}): Promise<Response> {
    return this.post('/app/api/login', { user: 'admin', password }, headers);
  }

  public async createProject(slug: string): Promise<ProjectView> {
    const res = await this.post('/api/projects', { slug, name: slug }, TestApp.bearer());
    if (res.status !== 201) throw new Error(`cannot create project: HTTP ${res.status}`);
    return (await res.json()) as ProjectView;
  }

  public static bearer(secret: string = TestApp.SECRET): Record<string, string> {
    return { authorization: `Bearer ${secret}` };
  }

  public static basic(password: string = TestApp.PASSWORD): Record<string, string> {
    return { authorization: `Basic ${Buffer.from(`admin:${password}`).toString('base64')}` };
  }
}
