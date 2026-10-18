import { injectable } from 'inversify';
import { z } from 'zod';
import { HttpError } from '../api/http-error.ts';
import type { MailSettingsInput } from './notify.models.ts';

/** Shape checks for the e-mail settings sent by the app; completeness (after keeping the stored password) is MailProfiles.smtpProblems. */
@injectable()
export class MailInputValidator {
  private static readonly MAX = 300;
  public static readonly MAX_RECIPIENTS = 50;

  private readonly settingsSchema = z.object({
    recipients: z
      .array(z.email().max(254))
      .max(MailInputValidator.MAX_RECIPIENTS)
      .default([])
      .transform((list) => [...new Set(list.map((e) => e.toLowerCase()))]),
    smtp: z
      .object({
        host: z.string().trim().max(MailInputValidator.MAX).default(''),
        port: z.coerce.number().int().min(1).max(65_535).default(587),
        secure: z.boolean().default(false),
        user: z.string().trim().max(MailInputValidator.MAX).default(''),
        password: z.string().max(MailInputValidator.MAX).optional(),
        from: z.string().trim().max(MailInputValidator.MAX).default(''),
      })
      .default({ host: '', port: 587, secure: false, user: '', from: '' }),
    subjectPrefix: z.string().trim().max(60).default(''),
  });

  private readonly testSchema = z.object({ to: z.email().max(254) });

  public parseSettings(body: unknown): MailSettingsInput {
    return this.parse(this.settingsSchema, body);
  }

  public parseTestRecipient(body: unknown): string {
    return this.parse(this.testSchema, body).to.toLowerCase();
  }

  private parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
    const parsed = schema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new HttpError(
        400,
        'Invalid request body',
        parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
      );
    }
    return parsed.data;
  }
}
