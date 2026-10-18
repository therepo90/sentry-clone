/** The mail service refused this recipient/message for good (e.g. HTTP 4xx, SMTP 5xx) - retrying will not help. */
export class MailRejectedError extends Error {
  public constructor(
    message: string,
    public readonly recipient: string,
  ) {
    super(message);
    this.name = 'MailRejectedError';
  }
}
