import type { Api } from './api.models.ts';
import { HttpApi } from './http-api.ts';
import { MockApi } from './mock-api.ts';

/** `npm run dev:mock` sets VITE_MOCK=true (.env.mock): the app runs on generated data without the API. */
export const isMock = import.meta.env.VITE_MOCK === 'true';

export const api: Api = isMock ? new MockApi() : new HttpApi();
