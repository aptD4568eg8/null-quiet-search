import { z } from 'zod';

export const engines = ['brave', 'bing', 'duckduckgo'] as const;
export type Engine = typeof engines[number];
export const engineNames: Record<Engine, string> = { brave: 'Brave', bing: 'Bing', duckduckgo: 'DuckDuckGo' };
export const searchState = z.object({
  q: z.string().optional(), lens: z.string().optional(), time: z.string().optional(),
  region: z.string().optional(), language: z.string().optional(), file: z.string().optional(),
  include: z.string().optional(), exclude: z.string().optional(), exact: z.string().optional(),
  sources: z.string().optional(), safe: z.string().optional(),
});
export type SearchState = z.infer<typeof searchState>;
export type SearchResult = { title: string; url: string; description: string; engines: Engine[] };
export type SourceStatus = { engine: Engine; state: 'ok' | 'unavailable'; count: number; message: string };
export type SearchResponse = { results: SearchResult[]; statuses: SourceStatus[]; elapsed: number };
export const emptyResponse: SearchResponse = { results: [], statuses: [], elapsed: 0 };
export const searchInput = searchState.extend({ q: z.string().trim().min(1).max(500),
  include: z.string().max(500).optional(), exclude: z.string().max(500).optional(),
  exact: z.string().max(200).optional(), sources: z.string().max(50).optional(),
});
export function selectedEngines(state: SearchState): Engine[] {
  if (!state.sources) return [...engines];
  return engines.filter(e => state.sources?.split(',').includes(e));
}
export function domains(text = ''): string[] {
  return text.split(/[\s,]+/).map(s => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] ?? '').filter(s => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
}
export function buildQuery(state: SearchState, now = new Date()): string {
  const parts = [state.q?.trim() ?? ''];
  if (state.exact?.trim()) parts.push(`"${state.exact.replaceAll('"', '').trim()}"`);
  const include = domains(state.include);
  if (include.length) parts.push(`(${include.map(d => `site:${d}`).join(' OR ')})`);
  parts.push(...domains(state.exclude).map(d => `-site:${d}`));
  if (['pdf', 'docx', 'txt'].includes(state.file ?? '')) parts.push(`filetype:${state.file}`);
  const lenses: Record<string, string> = {
    forums: '(site:reddit.com OR site:news.ycombinator.com OR site:stackoverflow.com)',
    academic: '(site:arxiv.org OR site:scholar.google.com OR site:pubmed.ncbi.nlm.nih.gov OR site:edu)',
    code: '(site:github.com OR site:gitlab.com OR site:stackoverflow.com)',
    independent: '-site:pinterest.com -site:facebook.com -site:instagram.com -site:amazon.com',
  };
  if (state.lens && lenses[state.lens]) parts.push(lenses[state.lens] ?? '');
  const days: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };
  const duration = days[state.time ?? ''];
  if (duration) { const date = new Date(now); date.setUTCDate(date.getUTCDate() - duration); parts.push(`after:${date.toISOString().slice(0, 10)}`); }
  return parts.join(' ').trim();
}
export function cleanUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    for (const key of [...url.searchParams.keys()]) if (/^utm_|^(fbclid|gclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
    url.hash = ''; return url.toString();
  } catch { return null; }
}
export function mergeResults(results: SearchResult[], state: SearchState): SearchResult[] {
  const map = new Map<string, SearchResult>();
  const blocked = domains(state.exclude), allowed = domains(state.include);
  for (const result of results) {
    const url = cleanUrl(result.url); if (!url) continue;
    const host = new URL(url).hostname.replace(/^www\./, '');
    const match = (d: string) => host === d || host.endsWith(`.${d}`);
    if (blocked.some(match) || (allowed.length && !allowed.some(match))) continue;
    if (['pdf', 'docx', 'txt'].includes(state.file ?? '') && !new URL(url).pathname.toLowerCase().endsWith(`.${state.file}`)) continue;
    const key = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    const existing = map.get(key);
    if (existing) existing.engines = [...new Set([...existing.engines, ...result.engines])];
    else map.set(key, { ...result, url, engines: [...result.engines] });
  }
  return [...map.values()].sort((a,b) => b.engines.length - a.engines.length).slice(0, 40);
}
