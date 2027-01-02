import { load } from 'cheerio/slim';
import { z } from 'zod';
import { buildQuery, cleanUrl, selectedCategory, mergeResults, searchPage, type Category, type Engine, type SearchState, type SearchResult, type SearchResponse } from './search';

export function engineUrl(engine: Engine, state: SearchState): URL {
  const category = selectedCategory(state);
  const url = new URL('https://www.bing.com/search');
  if (['images','videos','news'].includes(category)) url.pathname = `/${category}/search`;
  url.searchParams.set('q', buildQuery(state));
  url.searchParams.set('first', String((searchPage(state) - 1) * 10 + 1));
  url.searchParams.set('adlt', state.safe === 'off' ? 'off' : 'strict');
  if (['us','gb','de','fr','jp','au','ca'].includes(state.region ?? '')) url.searchParams.set('cc', state.region ?? '');
  if (['en','de','fr','ja','es'].includes(state.language ?? '')) url.searchParams.set('setlang', state.language ?? '');
  return url;
}
export function parseEngineHtml(html: string, engine: Engine, category: Category = 'all'): SearchResult[] {
  if (engine === 'bing' && ['images','videos','news'].includes(category)) return parseBingCategory(html, category);
  const $ = load(html), results: SearchResult[] = [];
  const selector = 'li.b_algo';
  $(selector).each((_, el) => {
    const item = $(el);
    if (item.closest('.b_ad, .result--ad, [data-type="ad"]').length || item.find('.ad, .badge-ad, [data-type="ad"]').length || /\bsponsored\b/i.test(item.attr('class') ?? '')) return;
    const link = item.find('h2 a').first();
    let href = link.attr('href') ?? '';
    try {
      if (engine === 'bing' && href.includes('/ck/a')) { const u = new URL(href, 'https://bing.com'); const value = u.searchParams.get('u'); if (value?.startsWith('a1')) href = new TextDecoder().decode(Uint8Array.from(atob(value.slice(2).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))); }
    } catch { return; }
    const url = cleanUrl(href), title = link.text().trim();
    if (!url || !title) return;
    const description = item.find('.b_caption p').first().text().trim();
    results.push({ title: title.slice(0, 300), url, description: description.slice(0, 1500), engines: [engine], rank: results.length + 1 });
  });
  return results;
}
const imageMetadata = z.object({ purl: z.string(), t: z.string().optional(), desc: z.string().optional() });
const videoMetadata = z.object({ murl: z.string().optional(), pgurl: z.string().optional() });
export function parseBingCategory(html: string, category: Category): SearchResult[] {
  const $ = load(html), results: SearchResult[] = [];
  const selector = category === 'images' ? 'a.iusc[m]' : category === 'videos' ? '.mc_vtvc[mmeta]' : '.news-card';
  $(selector).each((_, el) => {
    const item = $(el);
    if (item.closest('.b_ad, [data-type="ad"]').length || item.find('.ad, .badge-ad').length) return;
    try {
      let href = '', title = '', description = '';
      if (category === 'images') {
        const meta = imageMetadata.parse(JSON.parse(item.attr('m') ?? '{}'));
        href = meta.purl; title = meta.t ?? item.find('img').attr('alt') ?? ''; description = meta.desc ?? '';
      } else if (category === 'videos') {
        const meta = videoMetadata.parse(JSON.parse(item.attr('mmeta') ?? '{}'));
        href = meta.pgurl ?? meta.murl ?? ''; title = item.find('.mc_vtvc_title').text().trim(); description = item.find('.mc_vtvc_meta_block').text().trim();
      } else {
        href = item.attr('data-url') ?? item.find('a.title').attr('href') ?? ''; title = item.attr('data-title') ?? item.find('a.title').text().trim(); description = item.find('.snippet').text().trim();
      }
      const url = cleanUrl(href);
      if (url && title) results.push({ url, title: title.slice(0,300), description: description.slice(0,1500), engines: ['bing'], rank: results.length + 1, kind: category });
    } catch { /* An invalid card is not a result. */ }
  });
  return results;
}
async function fetchBingPage(state: SearchState): Promise<{ parsed: SearchResult[]; hasMore: boolean; noResults: boolean }> {
    const category = selectedCategory(state);
    const response = await fetch(engineUrl('bing', state), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NullSearch/1.0)', Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(12000), redirect: 'follow',
    });
    if (!response.ok) throw new Error(`Bing returned HTTP ${response.status}.`);
    // Bound the HTML body before buffering it in the shared worker.
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Bing returned an empty response.');
    const decoder = new TextDecoder();
    let html = '', bytes = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 3_000_000) throw new Error('Bing returned an oversized page.');
        html += decoder.decode(chunk.value, { stream: true });
      }
      html += decoder.decode();
    } finally { await reader.cancel(); }
    const parsed = parseEngineHtml(html, 'bing', category);
    const $ = load(html);
    const hasMore = searchPage(state) < 100 && ($('a.sb_pagN, a[title="Next page"], a[aria-label="Next page"]').length > 0);
    const noResults = $('li.b_no').length > 0 && /no results|did not match|check your spelling/i.test($('li.b_no').text());
    if (!parsed.length && !noResults) throw new Error(/anomaly-modal|challenge-form|verify you are human|captcha|cf-chl-/i.test(html) ? 'Bing blocked this automated request.' : 'Bing did not return readable results for this page.');
    return { parsed, hasMore, noResults };
}
export async function performSearch(state: SearchState): Promise<SearchResponse> {
  const started = Date.now();
  const category = selectedCategory(state);
  const { screenResults, suggestSearchWording } = await import('./relevance.server');
  let page: Awaited<ReturnType<typeof fetchBingPage>>;
  let interpretedQuery: string | undefined;
  try {
    page = await fetchBingPage(state);
    if (page.noResults) {
      const correction = await suggestSearchWording(state.q ?? '');
      if (correction) {
        interpretedQuery = correction;
        page = await fetchBingPage({ ...state, q: correction });
      }
    }
  } catch (error) {
    return { results: [], elapsed: Date.now() - started, statuses: [{ engine: 'bing', state: 'unavailable', count: 0, message: error instanceof Error ? error.message : 'Bing could not be reached.' }] };
  }
  const candidates = mergeResults(page.parsed, state);
  const screened = await screenResults(state.q ?? '', candidates, category);
  return { results: screened.results, ai: screened.ai, hasMore: page.hasMore, ...(interpretedQuery ? { interpretedQuery } : {}), elapsed: Date.now() - started,
    statuses: [{ engine: 'bing', state: 'ok', count: page.parsed.length, message: page.noResults ? 'Bing returned no results for this wording.' : '' }] };
}
