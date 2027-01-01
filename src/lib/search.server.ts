import { load } from 'cheerio/slim';
import { z } from 'zod';
import { buildQuery, cleanUrl, selectedCategory, mergeResults, selectedEngines, type Category, type Engine, type SearchState, type SearchResult, type SearchResponse, type SourceStatus } from './search';

export function engineUrl(engine: Engine, state: SearchState): URL {
  const category = selectedCategory(state);
  const url = new URL(engine === 'brave' ? 'https://search.brave.com/search' : engine === 'bing' ? 'https://www.bing.com/search' : 'https://html.duckduckgo.com/html/');
  if (engine === 'bing' && ['images','videos','news'].includes(category)) url.pathname = `/${category}/search`;
  url.searchParams.set('q', buildQuery(state));
  const country = ['us','gb','de','fr','jp','au','ca'].includes(state.region ?? '') ? state.region : '';
  const lang = ['en','de','fr','ja','es'].includes(state.language ?? '') ? state.language : '';
  if (engine === 'brave') {
    url.searchParams.set('source', 'web'); url.searchParams.set('safesearch', state.safe === 'off' ? 'off' : 'strict');
    if (country) url.searchParams.set('country', country.toUpperCase());
    if (lang) url.searchParams.set('search_lang', lang);
  } else if (engine === 'bing') {
    url.searchParams.set('qs', 'n'); url.searchParams.set('sp', '-1');
    url.searchParams.set('adlt', state.safe === 'off' ? 'off' : 'strict');
    if (country) url.searchParams.set('cc', country);
    if (lang) url.searchParams.set('setlang', lang);
  } else {
    url.searchParams.set('kp', state.safe === 'off' ? '-2' : '1');
    if (country) url.searchParams.set('kl', `${country}-${lang || 'en'}`);
  }
  return url;
}
export function parseEngineHtml(html: string, engine: Engine, category: Category = 'all'): SearchResult[] {
  if (engine === 'bing' && ['images','videos','news'].includes(category)) return parseBingCategory(html, category);
  const $ = load(html), results: SearchResult[] = [];
  const selector = engine === 'bing' ? 'li.b_algo' : engine === 'duckduckgo' ? '.result:not(.result--ad)' : '.snippet[data-type="web"], .snippet[data-type="organic"]';
  $(selector).each((_, el) => {
    const item = $(el);
    if (item.closest('.b_ad, .result--ad, [data-type="ad"]').length || item.find('.ad, .badge-ad, [data-type="ad"]').length || /\bsponsored\b/i.test(item.attr('class') ?? '')) return;
    const link = item.find(engine === 'bing' ? 'h2 a' : engine === 'duckduckgo' ? '.result__a' : 'a.heading-serp, a:has(.title)').first();
    let href = link.attr('href') ?? '';
    try {
      if (engine === 'duckduckgo') { const u = new URL(href, 'https://duckduckgo.com'); href = u.searchParams.get('uddg') ?? u.toString(); }
      if (engine === 'bing' && href.includes('/ck/a')) { const u = new URL(href, 'https://bing.com'); const value = u.searchParams.get('u'); if (value?.startsWith('a1')) href = new TextDecoder().decode(Uint8Array.from(atob(value.slice(2).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))); }
    } catch { return; }
    const url = cleanUrl(href), title = link.text().trim();
    if (!url || !title) return;
    const description = item.find(engine === 'bing' ? '.b_caption p' : engine === 'duckduckgo' ? '.result__snippet' : '.snippet-description, .content').first().text().trim();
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
async function directSearch(engine: Engine, state: SearchState): Promise<{ results: SearchResult[]; status: SourceStatus }> {
  const category = selectedCategory(state);
  if (engine !== 'bing' && ['images','videos','news'].includes(category)) return { results: [], status: { engine, state: 'unavailable', count: 0, message: `Direct ${category} search is not supported by this adapter. Choose Bing or use All.` } };
  try {
    const response = await fetch(engineUrl(engine, state), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NullSearch/1.0)', Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(12000), redirect: 'follow',
    });
    if (!response.ok) return { results: [], status: { engine, state: 'unavailable', count: 0, message: `Engine returned HTTP ${response.status}.` } };
    const html = await response.text();
    if (html.length > 3_000_000) throw new Error('Oversized response');
    const parsed = parseEngineHtml(html, engine, category);
    const results = mergeResults(parsed, state);
    const challenged = /anomaly-modal|challenge-form|verify you are human|captcha|challenge|cf-chl-/i.test(html);
    return { results, status: { engine, state: parsed.length ? 'ok' : 'unavailable', count: results.length, message: parsed.length ? '' : challenged ? 'This engine blocked the automated request.' : 'This engine did not return readable results.' } };
  } catch { return { results: [], status: { engine, state: 'unavailable', count: 0, message: 'This engine could not be reached.' } }; }
}
const searxResponse = z.object({ results: z.array(z.object({ title: z.string(), url: z.string(), content: z.string().optional(), engines: z.array(z.string()).optional(), engine: z.string().optional(), category: z.string().optional() })), unresponsive_engines: z.array(z.tuple([z.string(), z.string()])).optional() });
export async function performSearch(state: SearchState): Promise<SearchResponse> {
  const started = Date.now();
  const instance = process.env['SEARXNG_URL'];
  if (instance) {
    try {
      const url = new URL('search', instance.endsWith('/') ? instance : `${instance}/`);
      if (url.protocol !== 'https:') throw new Error('HTTPS required');
      url.searchParams.set('q', buildQuery(state)); url.searchParams.set('format', 'json');
      url.searchParams.set('categories', selectedCategory(state) === 'all' || selectedCategory(state) === 'podcasts' ? 'general' : selectedCategory(state));
      url.searchParams.set('engines', selectedEngines(state).join(',')); url.searchParams.set('safesearch', state.safe === 'off' ? '0' : '2');
      if (state.language) url.searchParams.set('language', state.language);
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Instance unavailable');
      const data = searxResponse.parse(await response.json());
      const results = data.results.flatMap(r => {
        const sources = selectedEngines(state).filter(e => (r.engines ?? [r.engine ?? '']).some(s => s.toLowerCase().startsWith(e)));
        return sources.length ? [{ title: r.title, url: r.url, description: load(r.content ?? '').text().slice(0,1500), engines: sources, kind: selectedCategory(state) }] : [];
      });
      return { results: mergeResults(results, state), elapsed: Date.now() - started, statuses: selectedEngines(state).map(engine => ({ engine, state: data.unresponsive_engines?.some(([e]) => e.startsWith(engine)) ? 'unavailable' : 'ok', count: results.filter(r => r.engines.includes(engine)).length, message: data.unresponsive_engines?.some(([e]) => e.startsWith(engine)) ? 'This engine is unavailable on the instance.' : '' })) };
    } catch { return { results: [], elapsed: Date.now() - started, statuses: selectedEngines(state).map(engine => ({ engine, state: 'unavailable', count: 0, message: 'The configured SearXNG instance is unavailable or JSON search is disabled.' })) }; }
  }
  const responses = await Promise.all(selectedEngines(state).map(engine => directSearch(engine, state)));
  return { results: mergeResults(responses.flatMap(r => r.results), state), statuses: responses.map(r => r.status), elapsed: Date.now() - started };
}
