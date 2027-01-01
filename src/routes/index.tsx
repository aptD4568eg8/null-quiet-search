import { createFileRoute, Link, useRouterState } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { queryOptions, useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Globe2, SlidersHorizontal, Sparkles, ShieldCheck, X, Settings2, Search, Loader2, Command, BookOpen, Code2, MessagesSquare, Leaf, RotateCcw, Moon, Sun } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { searchWeb, createOverview } from '@/lib/search.functions';
import { categories, selectedCategory, emptyResponse, engines, engineNames, searchState, selectedEngines, type SearchState, type SearchResult } from '@/lib/search';

function resultsOptions(state: SearchState) {
  return queryOptions({ queryKey: ['search', state], queryFn: () => state.q?.trim() ? searchWeb({ data: { ...state, q: state.q.trim().slice(0, 500) } }) : Promise.resolve(emptyResponse), staleTime: Infinity, gcTime: 0, retry: false });
}
export const Route = createFileRoute('/')({
  validateSearch: searchState,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(resultsOptions(deps)),
  head: () => ({ meta: [
    { title: 'null — The web, without the noise' },
    { name: 'description', content: 'A quiet metasearch engine. Brave, Bing, and DuckDuckGo, powerful filters, no ads, and AI only when you ask.' },
    { property: 'og:title', content: 'null — The web, without the noise' },
    { property: 'og:description', content: 'Search on your terms. A distraction-free metasearch engine with optional AI.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'referrer', content: 'no-referrer' },
  ] }),
  component: NullSearch,
  errorComponent: () => <main className="search-error"><h1>Search is taking a break.</h1><p>We couldn’t finish this request. Try a new search.</p><Link to="/">Back to null</Link></main>,
});
const lensOptions = [
  { value: 'all', label: 'All the web', icon: Globe2 },
  { value: 'forums', label: 'Discussions', icon: MessagesSquare },
  { value: 'academic', label: 'Academic', icon: BookOpen },
  { value: 'code', label: 'Code', icon: Code2 },
  { value: 'independent', label: 'Independent web', icon: Leaf },
];
function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: [string,string][]; onChange: (value: string) => void }) {
  return <Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="filter-select"><SelectValue /></SelectTrigger><SelectContent>{options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}</SelectContent></Select>;
}
function NullSearch() {
  const state = Route.useSearch(), navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(resultsOptions(state));
  const pending = useRouterState({ select: s => s.status === 'pending' });
  const [input, setInput] = useState(state.q ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState<SearchState>({});
  const [dialog, setDialog] = useState<'privacy' | 'settings' | 'shortcuts' | 'about' | 'ai' | null>(null);
  const [dark, setDark] = useState(false), [ready, setReady] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const overviewFn = useServerFn(createOverview);
  const overview = useMutation({ mutationFn: overviewFn });
  const activeEngines = selectedEngines(state);
  const hasSearch = Boolean(state.q?.trim());
  const advancedCount = ['time','region','language','file','include','exclude','exact','safe','match'].filter(k => Boolean(state[k as keyof SearchState])).length;
  useEffect(() => { setReady(true); }, []);
  useEffect(() => { setInput(state.q ?? ''); overview.reset(); }, [state.q, state.lens, state.time, state.region, state.language, state.file, state.include, state.exclude, state.exact, state.sources, state.safe, state.tab, state.match]);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    return () => document.documentElement.classList.remove('dark');
  }, [dark]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLElement && (['INPUT','TEXTAREA'].includes(e.target.tagName) || e.target.isContentEditable);
      if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === '?' && !typing) setDialog('shortcuts');
    }
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, []);
  function update(patch: SearchState) { void navigate({ to: '/', search: { ...state, ...patch } }); }
  function runOverview() { if (data.results.length && !overview.isPending) overview.mutate({ data: { query: state.q ?? '', results: data.results.slice(0,8).map(({title,url,description}) => ({title,url,description})) } }); }
  function openFilters() { setDraft({ ...state }); setFiltersOpen(true); }
  const resultSources = data.results.slice(0,8);
  return <div className={`null-app ${hasSearch ? 'has-results' : ''}`}>
    <header className="topbar">
      <Link to="/" className="brand" aria-label="null home"><span className="brand-symbol">∅</span><span>null<span className="brand-period">.</span></span></Link>
      <div className="header-actions"><button className="private-label" onClick={() => setDialog('privacy')}><ShieldCheck size={15} /> <span>Private by design</span></button><span className="header-divider"/><button className="icon-button" aria-label="Settings" onClick={() => setDialog('settings')}><Settings2 size={18}/></button></div>
    </header>
    <main className={hasSearch ? 'results-main' : 'home-main'}>
      <section className="search-workspace" aria-label="Search the web">
        {!hasSearch && <div className="identity"><div className="eyebrow"><span/> A LITTLE LESS INTERNET. A LITTLE MORE WEB.</div><h1>null<span>.</span></h1><p>The web, without the noise.</p></div>}
        <form className={`search-box ${pending ? 'searching' : ''}`} onSubmit={e => { e.preventDefault(); if (input.trim()) update({ q: input.trim().slice(0,500) }); }}>
          <Search size={21} className="search-leading" aria-hidden="true"/>
          <input ref={searchRef} aria-label="Search the web" placeholder="What are you looking for?" value={input} maxLength={500} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setInput(''); searchRef.current?.blur(); } }} autoComplete="off" spellCheck={false}/>
          {input && <button type="button" className="clear-search" aria-label="Clear search" onClick={() => { setInput(''); searchRef.current?.focus(); }}><X size={16}/></button>}
          <button type="submit" className="submit-search" aria-label="Search" disabled={pending || !input.trim()}>{pending ? <Loader2 size={20} className="spin"/> : <ArrowRight size={22}/>}</button>
        </form>
        <nav className="search-tabs" aria-label="Search categories">{categories.map(category => <Link key={category} to="/" activeOptions={{exact:true,includeSearch:true}} search={{...state, tab: category === 'all' ? undefined : category}} aria-current={selectedCategory(state) === category ? 'page' : undefined}>{category.charAt(0).toUpperCase() + category.slice(1)}</Link>)}</nav>
        <div className="search-tools">
          <div className="left-tools"><Select value={state.lens ?? 'all'} onValueChange={v => update({lens: v === 'all' ? undefined : v})}><SelectTrigger aria-label="Search lens" className="lens-trigger"><Globe2 size={15}/><SelectValue /></SelectTrigger><SelectContent>{lensOptions.map(({value,label,icon: Icon}) => <SelectItem key={value} value={value}><span className="lens-option"><Icon size={15}/>{label}</span></SelectItem>)}</SelectContent></Select><span className="tool-divider"/><button className={`tool-button ${advancedCount ? 'is-active' : ''}`} onClick={openFilters}><SlidersHorizontal size={15}/> Filters {advancedCount > 0 && <span className="count-badge">{advancedCount}</span>}</button></div>
          <button className="tool-button ai-button" disabled={overview.isPending || pending} onClick={() => setDialog('ai')}><Sparkles size={15}/>{overview.isPending ? 'Reading sources…' : 'AI overview'}<span className="optional-tag">optional</span></button>
        </div>
        {!hasSearch && <>
          <div className="engine-selection"><span className="engine-label">SEARCHING WITH</span>{engines.map(engine => <button key={engine} aria-pressed={activeEngines.includes(engine)} onClick={() => { const next = activeEngines.includes(engine) ? activeEngines.filter(e => e !== engine) : [...activeEngines,engine]; if (next.length) update({sources: next.length === 3 ? undefined : next.join(',')}); }} className={`engine-button ${activeEngines.includes(engine) ? 'selected' : ''}`}><span className={`engine-mark ${engine}`}>{engine === 'brave' ? 'B' : engine === 'bing' ? 'b' : 'D'}</span>{engineNames[engine]}{activeEngines.includes(engine) && <Check size={12}/>}</button>)}</div>
          <div className="quiet-manifesto"><span>No ads.</span><span>No sponsored results.</span><span>Just what you came for.</span></div>
          <div className="home-tip"><span className="tip-label">A SMALL TIP</span><p>Go deeper, not wider. <button onClick={openFilters}>Try a search lens <ArrowUpRight size={12}/></button></p></div>
        </>}
        {hasSearch && <div className="search-results">
          <p className="category-note">{state.match === 'relaxed' ? 'Broader matching · engine-ranked results' : 'Strict matching · all query words required. Broaden in Filters.'}</p><div className="results-summary"><span>{data.results.length} results <span className="elapsed">· {(data.elapsed / 1000).toFixed(2)} seconds</span></span><button className="reset-button" onClick={() => { void navigate({to:'/', search: {q: state.q, tab: state.tab}}); }}><RotateCcw size={12}/> Reset filters</button></div>
          {selectedCategory(state) !== 'all' && <p className="category-note">{selectedCategory(state) === 'podcasts' ? 'Podcast shows and episodes from podcast directories.' : `Dedicated ${selectedCategory(state)} results from supported engines. Source links only; no third-party previews load.`}</p>}
          <div className="source-statuses">{data.statuses.map(s => <span key={s.engine} className={s.state === 'unavailable' ? 'source-unavailable' : ''} title={s.message}><span className="status-dot"/>{engineNames[s.engine]} · {s.state === 'ok' ? `${s.count} results` : 'unavailable'}</span>)}</div>
          {data.statuses.some(s => s.state === 'unavailable') && <div className="source-notice">{data.statuses.filter(s => s.state === 'unavailable').map(s => <p key={s.engine}>{engineNames[s.engine]}: {s.message}</p>)}Some sources are unavailable or do not support this category. Available results are shown below.</div>}
          {(overview.isPending || overview.data || overview.isError) && <section className="overview-panel" aria-label="AI overview"><div className="overview-title"><Sparkles size={16}/><h2>AI overview</h2><span>ON YOUR TERMS</span></div>{overview.isPending ? <p role="status">Reading your search excerpts with Lovable AI…</p> : overview.data?.error || overview.isError ? <p role="alert">{overview.data?.error || 'The overview could not be completed.'}</p> : <p>{overview.data?.text.split(/(\[\d+\])/).map((part,i) => { const match = /^\[(\d+)\]$/.exec(part); const source = match ? resultSources[Number(match[1])-1] : undefined; return source ? <a key={i} href={source.url} target="_blank" rel="noopener noreferrer" className="citation">{part}</a> : part; })}</p>}<small>Based on search excerpts, not full pages. Always check the sources.</small></section>}
          {!data.results.length && <div className="empty-results"><Search size={26}/><h2>No results to show. No filler, either.</h2><p>{data.statuses.every(s => s.state === 'unavailable') ? 'The selected engines are unavailable for this request. Try again later or choose a different engine.' : 'Try fewer filters, a different lens, or a broader search.'}</p><button className="secondary-button" onClick={openFilters}>Adjust filters <SlidersHorizontal size={14}/></button></div>}
          {data.results.map((result,i) => <ResultItem key={result.url} result={result} number={i+1}/>)}
          {data.results.length > 0 && <p className="results-end">End of results. A good place to stop.</p>}
        </div>}
      </section>
    </main>
    <footer className="footer"><div className="footer-left"><span className="footer-note">Less, but better.</span><span className="footer-dot">/</span><button onClick={() => setDialog('about')}>About null</button><button onClick={() => setDialog('privacy')}>Privacy</button></div><button className="keyboard-help" onClick={() => setDialog('shortcuts')}><span><kbd>/</kbd> to search</span><span><kbd>?</kbd> for shortcuts</span></button><span className="footer-right"><span className="tiny-dot"/> YOUR SEARCH. YOUR TERMS.</span></footer>
    {ready && <span data-testid="app-ready" hidden/>}
    <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}><DialogContent className="filters-dialog"><DialogTitle>Less noise. More control.</DialogTitle><DialogDescription>Refine the web before you search. Filters are sent to your selected engines.</DialogDescription><form onSubmit={e => { e.preventDefault(); update(draft); setFiltersOpen(false); }}><div className="filter-grid">
      <label>Time range<FilterSelect label="Time range" value={draft.time ?? 'any'} options={ [['any','Any time'],['day','Past 24 hours'],['week','Past week'],['month','Past month'],['year','Past year']] } onChange={v => setDraft({...draft,time:v === 'any' ? undefined : v})}/></label>
      <label>File type<FilterSelect label="File type" value={draft.file ?? 'any'} options={ [['any','Any format'],['pdf','PDF'],['docx','Word document'],['txt','Plain text']] } onChange={v => setDraft({...draft,file:v === 'any' ? undefined : v})}/></label>
      <label>Region<FilterSelect label="Region" value={draft.region ?? 'any'} options={ [['any','All regions'],['us','United States'],['gb','United Kingdom'],['de','Germany'],['fr','France'],['jp','Japan'],['au','Australia'],['ca','Canada']] } onChange={v => setDraft({...draft,region:v === 'any' ? undefined : v})}/></label>
      <label>Language<FilterSelect label="Language" value={draft.language ?? 'any'} options={ [['any','Any language'],['en','English'],['de','German'],['fr','French'],['ja','Japanese'],['es','Spanish']] } onChange={v => setDraft({...draft,language:v === 'any' ? undefined : v})}/></label>
      <label className="full-width">Exact phrase<input placeholder="Words that belong together" value={draft.exact ?? ''} maxLength={200} onChange={e => setDraft({...draft,exact:e.target.value || undefined})}/></label>
      <label>Only these sites<input placeholder="e.g. wikipedia.org" value={draft.include ?? ''} maxLength={500} onChange={e => setDraft({...draft,include:e.target.value || undefined})}/></label>
      <label>Exclude these sites<input placeholder="e.g. pinterest.com" value={draft.exclude ?? ''} maxLength={500} onChange={e => setDraft({...draft,exclude:e.target.value || undefined})}/></label>
    </div><div className="safe-row"><div><strong>Strict query matching</strong><p>Require every query word in the title, excerpt, or address. Turn off to allow broader wording.</p></div><button type="button" className={`switch ${draft.match !== 'relaxed' ? 'on' : ''}`} role="switch" aria-label="Strict query matching" aria-checked={draft.match !== 'relaxed'} onClick={() => setDraft({...draft,match:draft.match === 'relaxed' ? undefined : 'relaxed'})}><span/></button></div><p className="filter-hint">Separate domains with commas. Time, region, and language depend on engine support.</p><div className="filter-engines"><span>Search engines</span><div>{engines.map(engine => <button type="button" key={engine} className={`engine-button ${selectedEngines(draft).includes(engine) ? 'selected' : ''}`} aria-pressed={selectedEngines(draft).includes(engine)} onClick={() => { const current = selectedEngines(draft); const next = current.includes(engine) ? current.filter(e => e !== engine) : [...current,engine]; if (next.length) setDraft({...draft,sources:next.length === 3 ? undefined : next.join(',')}); }}><Check size={12} className={selectedEngines(draft).includes(engine) ? '' : 'invisible'}/>{engineNames[engine]}</button>)}</div></div><div className="safe-row"><div><strong>Safe search</strong><p>Ask engines to filter explicit content.</p></div><button type="button" className={`switch ${draft.safe !== 'off' ? 'on' : ''}`} role="switch" aria-label="Safe search" aria-checked={draft.safe !== 'off'} onClick={() => setDraft({...draft,safe:draft.safe === 'off' ? undefined : 'off'})}><span/></button></div><div className="dialog-footer"><button type="button" className="reset-button" onClick={() => setDraft({q:state.q,lens:state.lens,tab:state.tab})}><RotateCcw size={13}/> Reset all</button><button type="submit" className="primary-button">Apply filters <ArrowRight size={15}/></button></div></form></DialogContent></Dialog>
    <Dialog open={dialog !== null} onOpenChange={open => { if (!open) setDialog(null); }}><DialogContent className="info-dialog"><DialogTitle>{dialog === 'privacy' ? 'Your search is yours.' : dialog === 'settings' ? 'Make room for focus.' : dialog === 'shortcuts' ? 'Keep your hands on the keys.' : dialog === 'ai' ? 'AI, only when you ask.' : 'Meet null.'}</DialogTitle><DialogDescription>{dialog === 'privacy' ? 'Privacy is a design choice, not a checkbox.' : dialog === 'ai' ? 'An optional overview. Never a replacement for the web.' : dialog === 'shortcuts' ? 'A few shortcuts. Nothing to memorize.' : dialog === 'settings' ? 'A quieter corner of the internet.' : 'Less noise. More signal.'}</DialogDescription>
      {dialog === 'privacy' && <div className="info-copy"><p>Searches go through null’s server. We don’t forward your browser cookies or personal IP address to the engines. null adds no ad tags, third-party favicons, or search-history storage.</p><p>Your query is sent to the engines you select. Their privacy policies still apply. Search text and filters appear in your browser’s address and history, and hosting services may retain request logs.</p><p>AI is off until you explicitly request an overview. Then your query and up to eight result excerpts are sent to Lovable AI.</p><div className="policy-links"><a href="https://search.brave.com/help/privacy-policy" target="_blank" rel="noreferrer">Brave <ArrowUpRight size={12}/></a><a href="https://www.microsoft.com/en-us/privacy/privacystatement" target="_blank" rel="noreferrer">Microsoft <ArrowUpRight size={12}/></a><a href="https://duckduckgo.com/privacy" target="_blank" rel="noreferrer">DuckDuckGo <ArrowUpRight size={12}/></a></div></div>}
      {dialog === 'settings' && <div className="settings-content"><div className="setting-row"><span>Appearance</span><div><button className={!dark ? 'active' : ''} onClick={() => setDark(false)}><Sun size={15}/> Light</button><button className={dark ? 'active' : ''} onClick={() => setDark(true)}><Moon size={15}/> Dark</button></div></div><p>Appearance lasts for this visit. No cookies needed.</p><button className="secondary-button" onClick={() => { setDialog(null); openFilters(); }}>Search preferences <SlidersHorizontal size={14}/></button></div>}
      {dialog === 'shortcuts' && <div className="shortcut-list"><div><span>Focus search</span><span><kbd>/</kbd> or <kbd><Command size={11}/> K</kbd></span></div><div><span>Search</span><kbd>Enter</kbd></div><div><span>Clear search input</span><kbd>Esc</kbd></div><div><span>Show shortcuts</span><kbd>?</kbd></div></div>}
      {dialog === 'ai' && <div className="info-copy"><p>Get a concise, source-cited overview using Lovable AI. Your query and up to eight search excerpts will be sent only after you click below.</p><p>AI can make mistakes. Read the original sources for the full picture.</p>{data.results.length ? <button className="primary-button" disabled={overview.isPending || Boolean(overview.data)} onClick={() => { runOverview(); setDialog(null); }}><Sparkles size={15}/> {overview.data ? 'Overview already requested' : 'Generate AI overview'}</button> : <p className="ai-no-results">Search first. An overview needs real results to work with.</p>}</div>}
      {dialog === 'about' && <div className="info-copy"><p>null is a small act of subtraction. Three search engines, one quiet place to look. No ads. No sponsored placements. No automatic AI answers.</p><p>Search lenses let you narrow the web to discussions, academic sources, code, or a little more of the independent web. Advanced filters give you control over sites, dates, languages, and formats.</p><p>Direct engine searches are experimental. Engines can block requests or change their pages. null tells you when that happens instead of inventing results.</p></div>}
    </DialogContent></Dialog>
  </div>;
}
function ResultItem({ result, number }: { result: SearchResult; number: number }) {
  const url = new URL(result.url);
  return <article className="result-item"><span className="result-number">{String(number).padStart(2,'0')}</span><div className="result-body"><div className="result-source"><span className="site-initial">{url.hostname.replace(/^www\./,'').charAt(0).toUpperCase()}</span><span>{url.hostname.replace(/^www\./,'')}</span><span className="result-engines">{result.engines.map(e => engineNames[e]).join(' · ')}</span></div><h2><a href={result.url} target="_blank" rel="noopener noreferrer">{result.title}<ArrowUpRight size={16}/></a></h2>{result.description && <p>{result.description}</p>}<span className="result-path">{url.pathname === '/' ? url.origin : `${url.hostname}${url.pathname}`}</span></div></article>;
}
