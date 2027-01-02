import { describe, expect, it, vi, beforeEach } from 'vitest';
import { streamResponse } from '@lovable.dev/ai-gateway';
import { applyScreening, screenResults } from '@/lib/relevance.server';
import type { SearchResult } from '@/lib/search';

vi.mock('@lovable.dev/ai-gateway', () => ({ streamResponse: vi.fn(), GatewayError: class extends Error {} }));
const results: SearchResult[] = [
  { title: 'IShowSpeed', url: 'https://example.org/creator', description: 'Streamer', engines: ['bing'] },
  { title: 'Speed limits', url: 'https://example.org/roads', description: 'Road signs', engines: ['bing'] },
];
beforeEach(() => vi.resetAllMocks());
describe('conservative AI screening', () => {
  it('removes only supplied unrelated IDs and preserves source order', () => {
    expect(applyScreening(results, [1, 900]).results).toEqual([results[0]]);
  });
  it('never empties Bing results when AI rejects everything', () => {
    expect(applyScreening(results, [0, 1])).toMatchObject({ results, ai: { state: 'fallback', removed: 0 } });
  });
  it('analyzes the query and real excerpts with Lovable AI', async () => {
    vi.mocked(streamResponse).mockResolvedValue((async function* () {
      yield { type: 'response.output_text.delta', delta: '{"reject":[1]}' };
      yield { type: 'response.completed' };
    })() as never);
    expect((await screenResults('I show Speed', results, 'all')).results).toEqual([results[0]]);
    expect(streamResponse).toHaveBeenCalledWith(expect.objectContaining({ input: expect.stringContaining('I show Speed') }));
  });
  it('keeps Bing results when AI is unavailable', async () => {
    vi.mocked(streamResponse).mockRejectedValue(new Error('Unavailable'));
    expect(await screenResults('I show Speed', results, 'all')).toMatchObject({ results, ai: { state: 'unavailable' } });
  });
  it('does not apply incomplete AI output', async () => {
    vi.mocked(streamResponse).mockResolvedValue((async function* () {
      yield { type: 'response.output_text.delta', delta: '{"reject":[0]}' };
    })() as never);
    expect((await screenResults('I show Speed', results, 'all')).results).toEqual(results);
  });
});