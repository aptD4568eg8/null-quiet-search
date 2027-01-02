import { afterEach, describe, expect, it, vi } from 'vitest';
import { performSearch } from '@/lib/search.server';

vi.mock('@/lib/relevance.server', () => ({ screenResults: async (_query: string, results: unknown[]) => ({ results, ai: { state: 'screened', removed: 0, message: 'Screened' } }) }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('Bing-only search pipeline', () => {
  it('ignores legacy engine and instance choices and extracts every organic entry', async () => {
    vi.stubEnv('SEARXNG_URL', 'https://other-engine.example');
    const html = Array.from({ length: 45 }, (_, i) => `<li class="b_algo"><h2><a href="https://example.org/${i}">IShowSpeed ${i}</a></h2><div class="b_caption"><p>Creator</p></div></li>`).join('') + '<a class="sb_pagN" href="/search?q=test&first=11">Next</a>';
    const fetcher = vi.fn().mockResolvedValue(new Response(html));
    vi.stubGlobal('fetch', fetcher);
    const response = await performSearch({ q: 'I show Speed', sources: 'brave,duckduckgo' });
    expect(response.results).toHaveLength(45);
    expect(response.hasMore).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(new URL(fetcher.mock.calls[0]?.[0]).hostname).toBe('www.bing.com');
    expect(response.statuses.map(s => s.engine)).toEqual(['bing']);
  });
  it('reports Bing blocking without substituting results', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Blocked', { status: 403 })));
    expect(await performSearch({ q: 'I show Speed' })).toMatchObject({ results: [], statuses: [{ engine: 'bing', state: 'unavailable' }] });
  });
});