/** A long-running part of the process (API server, worker) that can be started and stopped. */
export interface Startable {
  start(): Promise<void>;
  stop(): Promise<void>;
}

/** What an entry point runs. */
export interface RunnableApplication {
  run(): Promise<void>;
}
