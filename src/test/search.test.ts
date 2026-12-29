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
