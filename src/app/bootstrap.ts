import 'reflect-metadata';
import { ConfigError, ConfigLoader } from '../config/config-loader.ts';
import { ContainerBuilder } from '../di/container.ts';
import type { RunnableApplication } from './app.models.ts';

/** Loads config, builds the DI container and runs one application. Used by entry points. */
export class Bootstrap {
  public constructor(private readonly applicationToken: symbol) {}

  public async run(env: Readonly<Record<string, string | undefined>>): Promise<void> {
    try {
      const config = new ConfigLoader(env).load();
      const container = ContainerBuilder.build(config);
      await container.get<RunnableApplication>(this.applicationToken).run();
    } catch (err) {
      if (err instanceof ConfigError) console.error(err.message);
      else console.error(JSON.stringify({ level: 'error', msg: 'fatal startup error', err: String((err as Error)?.stack ?? err) }));
      process.exit(1);
    }
  }
}
