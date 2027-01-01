import { describe, expect, it } from 'vitest';
import { buildQuery, cleanUrl, mergeResults, selectedEngines, type SearchResult } from '@/lib/search';
const result = (url: string, engine: 'brave' | 'bing' = 'brave'): SearchResult => ({ title:'A page',url,description:'An excerpt',engines:[engine] });
describe('null search rules', () => {
  it('searches all three engines by default', () => { expect(selectedEngines({})).toEqual(['brave','bing','duckduckgo']); });
  it('only searches engines explicitly selected', () => { expect(selectedEngines({sources:'bing'})).toEqual(['bing']); });
  it('combines exact phrases, site rules, file type, lens, and time', () => { expect(buildQuery({q:'privacy',exact:'local first',include:'example.org',exclude:'pinterest.com',file:'pdf',lens:'code',time:'week'},new Date('2026-12-29T00:00:00Z'))).toBe('privacy "local first" (site:example.org) -site:pinterest.com filetype:pdf (site:github.com OR site:gitlab.com OR site:stackoverflow.com) after:2026-12-22'); });
  it('enforces exclusions on subdomains without excluding similar domains', () => { expect(mergeResults([result('https://a.example.com'),result('https://notexample.com')],{exclude:'example.com'}).map(r=>r.url)).toEqual(['https://notexample.com/']); });
  it('enforces site allowlists', () => { expect(mergeResults([result('https://example.org'),result('https://other.org')],{include:'example.org'})).toHaveLength(1); });
  it('enforces requested file extensions', () => { expect(mergeResults([result('https://example.org/a.pdf'),result('https://example.org/page')],{file:'pdf'}).map(r=>r.url)).toEqual(['https://example.org/a.pdf']); });
  it('deduplicates results, removes tracking, and retains engine attribution', () => { const merged = mergeResults([result('https://www.example.org/a?utm_source=ads'),result('https://example.org/a','bing')],{}); expect(merged).toHaveLength(1); expect(merged[0]?.engines).toEqual(['brave','bing']); expect(merged[0]?.url).not.toContain('utm_'); });
  it('rejects unsafe result links', () => { expect(cleanUrl('javascript:alert(1)')).toBeNull(); });
});

describe('quality and category rules', () => {
  it('enforces an exact phrase in visible source excerpts', () => {
    expect(mergeResults([{...result('https://example.org/right'),title:'Local first software'}, {...result('https://example.org/wrong'),title:'Local weather'}], {exact:'local first'}).map(r=>r.url)).toEqual(['https://example.org/right']);
  });
  it('enforces quoted query phrases', () => {
    expect(mergeResults([result('https://example.org')], {q:'"missing phrase"'})).toEqual([]);
  });
  it('enforces lenses even if an engine ignores site operators', () => {
    expect(mergeResults([result('https://github.com/project'),result('https://example.org')],{lens:'code'}).map(r=>r.url)).toEqual(['https://github.com/project']);
  });
  it('uses original engine positions, not input order', () => {
    expect(mergeResults([{...result('https://example.org/low'),rank:20},{...result('https://example.org/top'),rank:1}],{}).map(r=>r.url)).toEqual(['https://example.org/top','https://example.org/low']);
  });
  it('does not boost duplicates from the same engine', () => {
    expect(mergeResults([{...result('https://example.org/low'),rank:20},{...result('https://example.org/low'),rank:20},{...result('https://example.org/top'),rank:1}],{})[0]?.url).toBe('https://example.org/top');
  });
  it('rewards cross-engine agreement at strong original positions', () => {
    expect(mergeResults([{...result('https://example.org/single'),rank:1},{...result('https://example.org/shared'),rank:2},{...result('https://example.org/shared','bing'),rank:2}],{})[0]?.url).toBe('https://example.org/shared');
  });
  it('does not put ordinary web links into category results', () => {
    for (const tab of ['images','videos','news']) expect(mergeResults([result('https://example.org')],{tab})).toEqual([]);
  });
  it('keeps genuine category results', () => {
    expect(mergeResults([{...result('https://example.org/news'),kind:'news'}],{tab:'news'})).toHaveLength(1);
  });
  it('limits podcasts to podcast sources and excludes music tracks', () => {
    expect(mergeResults([result('https://open.spotify.com/track/abc'),result('https://open.spotify.com/show/abc'),result('https://podcasts.apple.com/us/podcast/example/id123'),result('https://example.org')],{tab:'podcasts'})).toHaveLength(2);
    expect(buildQuery({q:'science',tab:'podcasts'})).toContain('podcast (site:podcasts.apple.com');
  });
});

describe('strict query evidence', () => {
  const page = (title: string, url: string): SearchResult => ({ title, url, description:'', engines:['bing'] });
  it('rejects snake videos for a programming query', () => {
    expect(mergeResults([page('Python programming lesson','https://example.org/code'),page('Giant Python Snake','https://example.org/snake')],{q:'python programming',tab:'all'}).map(r=>r.url)).toEqual(['https://example.org/code']);
  });
  it('ignores question words but keeps the topic words', () => {
    expect(mergeResults([page('Quantum computing explained','https://example.org/topic')],{q:'what is quantum computing'})).toHaveLength(1);
  });
  it('lets users broaden wording without changing engine order', () => {
    expect(mergeResults([page('Python lesson','https://example.org/code')],{q:'python programming',match:'relaxed'})).toHaveLength(1);
  });
});
