import { describe, expect, it } from 'vitest';
import { engineUrl, parseEngineHtml } from '@/lib/search.server';

describe('engine adapters', () => {
  it('requests later Bing pages while retaining the query', () => {
    const url = engineUrl('bing', { q: 'I show Speed', page: '3' });
    expect(url.hostname).toBe('www.bing.com');
    expect(url.searchParams.get('first')).toBe('21');
    expect(url.searchParams.get('q')).toBe('I show Speed');
  });
  it('requests the dedicated Bing category without changing the query', () => {
    for (const tab of ['images','videos','news']) {
      const url = engineUrl('bing', {q:'python programming',tab});
      expect(url.pathname).toBe(`/${tab}/search`);
      expect(url.searchParams.get('q')).toBe('python programming');
    }
  });
  it('extracts image source pages without exposing thumbnail requests', () => {
    const html = `<a class="iusc" m='{"purl":"https://example.org/photo","t":"A mountain","murl":"https://tracker.org/image"}'></a>`;
    expect(parseEngineHtml(html,'bing','images')).toEqual([{url:'https://example.org/photo',title:'A mountain',description:'',engines:['bing'],rank:1,kind:'images'}]);
  });
  it('extracts original videos rather than Bing playback links', () => {
    expect(parseEngineHtml(`<div class="mc_vtvc" mmeta='{"pgurl":"https://www.youtube.com/watch?v=abc"}'><div class="mc_vtvc_title">Python lesson</div></div>`,'bing','videos')[0]?.url).toBe('https://www.youtube.com/watch?v=abc');
  });
  it('extracts news cards and excludes sponsored containers', () => {
    const card = `<div class="news-card" data-url="https://example.org/article" data-title="News"><div class="snippet">Report</div></div>`;
    expect(parseEngineHtml(card + `<div class="b_ad">${card}</div>`,'bing','news')).toHaveLength(1);
  });
  it('keeps organic web order and rejects advertisements', () => {
    const card = `<li class="b_algo"><h2><a href="https://python.org">Python</a></h2><div class="b_caption"><p>Programming</p></div></li>`;
    expect(parseEngineHtml(`<ul>${card}</ul><div class="b_ad"><ul>${card}</ul></div>`,'bing')).toHaveLength(1);
  });
  it('does not turn malformed category cards into web results', () => {
    expect(parseEngineHtml(`<a class="iusc" m="invalid"></a><li class="b_algo"><h2><a href="https://example.org">Web page</a></h2></li>`,'bing','images')).toEqual([]);
  });
});
