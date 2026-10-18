/** A CouchDB request that did not end with an expected status. */
export class CouchError extends Error {
  public constructor(
    public readonly operation: string,
    public readonly status: number,
    body: unknown,
  ) {
    super(`CouchDB ${operation} failed: HTTP ${status} ${JSON.stringify(body)?.slice(0, 300) ?? ''}`);
    this.name = 'CouchError';
  }
}
