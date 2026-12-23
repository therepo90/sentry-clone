import type { QueueDefinition } from '../config/config.models.ts';
import type { QueueStateCount } from '../queue/queue.models.ts';

/** In-memory stand-in for QueueService: remembers what was sent, a repeated id is a duplicate (null). */
export class FakeQueueService {
  public readonly sent: { queue: string; id: string | undefined; data: object }[] = [];

  public async send<T extends object>(queue: QueueDefinition, data: T, id?: string): Promise<string | null> {
    if (id && this.sent.some((s) => s.id === id)) return null;
    this.sent.push({ queue: queue.name, id, data });
    return id ?? String(this.sent.length);
  }

  public async stateCounts(): Promise<QueueStateCount[]> {
    return [];
  }

  public async ping(): Promise<boolean> {
    return true;
  }
}
