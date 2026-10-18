import type { Router } from 'express';

/** Anything that contributes routes to the API server. */
export interface Controller {
  readonly basePath: string;
  router(): Router;
}

export interface HealthResponse {
  ok: boolean;
  postgres: boolean;
  couchdb: boolean;
}

/** Memory figures in MB (1 MB = 1024 * 1024 bytes). */
export interface MemoryMb {
  rss: number;
  heapUsed: number;
  heapTotal: number;
  external: number;
  maxRss: number;
}

/** GET /metrics response. */
export interface MetricsResponse {
  timestamp: string;
  uptimeSec: number;
  pid: number;
  node: string;
  memory: MemoryMb;
  system: { totalMb: number; freeMb: number; usedPercent: number };
  /** queue name -> state -> jobs (not archived yet); null when Postgres is unreachable. */
  queues: Record<string, Record<string, number>> | null;
}
