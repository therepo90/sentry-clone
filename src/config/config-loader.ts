import type { AppConfig, ConfigIssue } from './config.models.ts';
import { envSchema } from './config.schema.ts';

export class ConfigError extends Error {
  public readonly issues: ConfigIssue[];

  public constructor(issues: ConfigIssue[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i.path}: ${i.message}`).join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

/**
 * The only place that turns environment variables into configuration.
 * Gets the environment injected (no direct process.env access) so it is testable.
 */
export class ConfigLoader {
  public constructor(private readonly env: Readonly<Record<string, string | undefined>>) {}

  public load(): AppConfig {
    const raw: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.env)) {
      if (value !== undefined && value.trim() !== '') raw[key] = value.trim();
    }
    const parsed = envSchema.safeParse(raw);
    if (!parsed.success) {
      const issues: ConfigIssue[] = parsed.error.issues.map((i: { path: PropertyKey[]; message: string }) => ({
        path: i.path.map(String).join('.') || '(root)',
        message: i.message,
      }));
      throw new ConfigError(issues);
    }
    return Object.freeze(parsed.data) as AppConfig;
  }
}
