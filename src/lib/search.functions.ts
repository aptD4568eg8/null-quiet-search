import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { searchInput } from './search';

export const searchWeb = createServerFn({ method: 'POST' })
  .inputValidator((data) => searchInput.parse(data))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'no-store');
    const { performSearch } = await import('./search.server');
    return performSearch(data);
  });
export const createOverview = createServerFn({ method: 'POST' })
  .inputValidator((data) => z.object({ query: z.string().min(1).max(500), results: z.array(z.object({ title: z.string().max(300), url: z.string().url().max(3000), description: z.string().max(1500) })).min(1).max(8) }).parse(data))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'no-store');
    const { summarize } = await import('./overview.server');
    return summarize(data);
  });
