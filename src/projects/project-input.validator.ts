import { injectable } from 'inversify';
import { z } from 'zod';
import { HttpError } from '../api/http-error.ts';
import type { CreateProjectInput, UpdateProjectInput } from './projects.models.ts';

/** Validates admin API bodies for projects. */
@injectable()
export class ProjectInputValidator {
  /** Lowercase, URL-safe; used in URLs, document ids and e-mail subjects. */
  public static readonly SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
  private readonly createSchema = z.object({
    slug: z.string().regex(ProjectInputValidator.SLUG, 'lowercase letters, digits and "-", max 63 characters'),
    name: z.string().trim().min(1).max(200).optional(),
  });

  private readonly updateSchema = z.object({ name: z.string().trim().min(1).max(200) });

  public parseCreate(body: unknown): CreateProjectInput {
    const b = this.parse(this.createSchema, body);
    return { slug: b.slug, name: b.name ?? b.slug };
  }

  public parseUpdate(body: unknown): UpdateProjectInput {
    return this.parse(this.updateSchema, body);
  }

  public static isSlug(value: string): boolean {
    return ProjectInputValidator.SLUG.test(value);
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
