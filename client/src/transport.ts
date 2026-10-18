import type { BatchResult, LightyEvent, ParsedDsn, SendOutcome } from './client.models.js';

/** Sends batches with fetch (Node 18+, browsers). Never throws: every failure becomes an outcome. */
export class HttpTransport {
  private static readonly RETRY_STATUS = new Set([408, 425, 429]);
  private readonly url: string;

  public constructor(
    private readonly dsn: ParsedDsn,
    private readonly timeoutMs: number,
  ) {
    this.url = `${dsn.baseUrl}/api/projects/${encodeURIComponent(dsn.projectSlug)}/events/batch`;
  }

  public async send(events: LightyEvent[], timeoutMs = this.timeoutMs): Promise<SendOutcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Project-Key': this.dsn.projectKey },
        body: JSON.stringify({ events }),
        signal: controller.signal,
        keepalive: false,
      });
      const text = await res.text().catch(() => '');
      if (res.ok) {
        const results = HttpTransport.results(text);
        return { kind: 'sent', invalid: results.filter((r) => r.status === 'invalid') };
      }
      if (res.status === 413) return { kind: 'too-large' };
      if (res.status >= 500 || HttpTransport.RETRY_STATUS.has(res.status)) return { kind: 'retry', reason: `HTTP ${res.status}` };
      return { kind: 'drop', reason: `HTTP ${res.status} ${text.slice(0, 200)}` };
    } catch (err) {
      return { kind: 'retry', reason: controller.signal.aborted ? `timeout after ${timeoutMs} ms` : String((err as Error)?.message ?? err) };
    } finally {
      clearTimeout(timer);
    }
  }

  private static results(text: string): BatchResult[] {
    try {
      const body = JSON.parse(text) as { results?: BatchResult[] };
      return Array.isArray(body.results) ? body.results : [];
    } catch {
      return [];
    }
  }
}
