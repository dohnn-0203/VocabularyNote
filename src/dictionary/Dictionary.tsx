import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, ChevronRight, Clock3, Plus, SearchX, Sparkles, Star, X } from 'lucide-react'
import type { Library, Word } from '../model'
import { collectWord } from '../senses'
import { BookOptions } from '../OrganizeDialogs'
import { bookPath, matchingBooks } from '../organize'
import { Speaker } from '../ui'
import { loadDetail, type Detail } from './lexicon'
import { clean, combineDetails, examplesFor, findMatches, isEnglish, isKorean, loadData, lookupFor, previewMeaning, type Data } from './lookup'
import { forgetLookups, lookupOnline, type Result } from './online'
import { SearchBox } from './SearchBox'
import { Definitions, Examples } from './Definitions'
import './dictionary.css'

type Props = {
  term: string, onTerm: (word: string) => void, lib: Library,
  active: string, onSave: (word: Word) => void, onCreate: (term: string) => void, onBook: (id: string) => void,
  temporary: boolean,
}

function recentWords(key: string): string[] {
  try {
    const items = JSON.parse(localStorage.getItem(key) ?? '[]')
    return items.filter((q: unknown) => typeof q === 'string' && q.length <= 100 && (isEnglish(q) || isKorean(q))).slice(0, 8)
  } catch { return [] }
}

function SearchResult({ term, data, lib, active, bookId, setBookId, onSave, onCreate, onBook, onTerm, featured }: Omit<Props, 'temporary'> & {
  data?: Data, featured: boolean, bookId: string, setBookId: (id: string) => void,
}) {
  const [online, setOnline] = useState<Result>()
  const [detail, setDetail] = useState<Detail>()
  const [loaded, setLoaded] = useState(featured)
  const [missing, setMissing] = useState(false)
  const [requested, setRequested] = useState(false)
  const fallback = !data?.index.has(term)
  const allowOnline = location.protocol !== 'file:' && !new URLSearchParams(location.search).has('offline')
  const queryOnline = allowOnline && !featured && (fallback || requested)
  useEffect(() => {
    if (featured) return
    let active = true
    void loadDetail(term).then(value => {
      if (active) { setDetail(value); setLoaded(true) }
    }, () => {
      if (active) { setMissing(true); setLoaded(true) }
    })
    return () => { active = false }
  }, [term, featured])
  useEffect(() => {
    if (!queryOnline) return
    let active = true
    void lookupOnline(term).then(result => { if (active) setOnline(result) })
    return () => { active = false }
  }, [term, queryOnline])
  const saved = lib.words.filter(w => clean(w.term) === term)
  const extra = combineDetails(detail, online?.extra)
  const entry = lookupFor(term, saved, data, extra)
  const general = useMemo(() => data && !featured ? examplesFor(data, term) : [], [data, term, featured])
  const examples = general.filter(pair => !entry.senses.some(sense => sense.example === pair.example))
  const english = extra.english
  const stored = saved.find(w => w.bookId === bookId) ?? saved[0]
  const locations = saved.length ? matchingBooks(lib, term) : []
  const phonetic = stored?.phonetic || entry.phonetic
  const senses = entry.senses.length ? entry.senses : english
  const hasMeanings = senses.length > 0
  const pending = queryOnline && !online
  const roots = detail?.roots ?? []
  const related = (label: string, items: string[]) => items.length > 0 && <div className="dict-related">
    <b>{label}</b><div>{items.map(word => <button key={word} onClick={() => onTerm(word)}>{word}</button>)}</div>
  </div>
  function collect() {
    onSave(collectWord(saved, bookId, term, { phonetic, senses }, active === 'stars'))
  }
  return <>
    {(hasMeanings || examples.length > 0 || roots.length > 0) && <section className="panel dict-block dict-results">
      {featured && <div className="dict-featured"><Sparkles size={17} />오늘의 단어</div>}
      <div className="dict-head">
        <h2 lang="en">{term}</h2>
        {stored && <button className="dict-star" onClick={() => onBook(stored.bookId)}
          title="저장한 단어장 열기"><Star fill="currentColor" size={18} />저장됨</button>}
        {featured && <button className="dict-open" onClick={() => onTerm(term)}>자세히 보기<ChevronRight size={16} /></button>}
      </div>
      <div className="dict-voices">
        {phonetic && <span lang="en">[{phonetic}]</span>}
        <Speaker key={term + 'us'} text={term} caption="미국" label={term + ' 미국식 발음 듣기'} />
        <Speaker key={term + 'uk'} text={term} caption="영국" lang="en-GB" label={term + ' 영국식 발음 듣기'} />
      </div>
      {related('기본형', roots)}
      {saved.some(w => w.originalMeaning !== undefined) && <p className="dict-fineprint">내 단어장에 정리한 뜻을 먼저 표시해요.</p>}
      {hasMeanings && <div className="dict-collect">
        <h3>{entry.senses.length ? '한국어 뜻' : '영영 풀이'}</h3>
        <div className="dict-destination">
          {lib.books.length > 1 && <select aria-label="저장할 단어장" value={bookId} onChange={e => setBookId(e.target.value)}>
            <BookOptions lib={lib} />
          </select>}
          <button type="button" className="btn primary" onClick={collect} disabled={pending}
            title="모든 품사와 뜻을 함께 담아요"><Plus size={17} />단어 담기</button>
        </div>
      </div>}
      {!!locations.length && <p className="stored-in">저장된 단어장 {locations.map(b =>
        <button key={b.id} onClick={() => onBook(b.id)}>{bookPath(lib, b)}</button>)}</p>}
      {entry.senses.length > 0 ? <Definitions senses={entry.senses} term={term} pairs={data?.pairsByExample} /> :
        english.length > 0 ? <Definitions senses={english} term={term} english /> :
        loaded && !pending && <button className="btn" onClick={() => onCreate(term)}>직접 단어 추가</button>}
      {related('유의어', entry.synonyms)}
      {related('반의어', entry.antonyms)}
    </section>}
    {!loaded && <p className="dict-status" role="status">영영 풀이를 불러오고 있어요…</p>}
    {missing && <p className="dict-status" role="status">영영 자료를 불러오지 못했어요. 다른 사전 자료는 계속 볼 수 있어요.</p>}
    {!featured && allowOnline && !queryOnline && <button className="btn dict-online" onClick={() => setRequested(true)}>
      온라인 사전에서 더 찾기 <ArrowRight size={16} />
    </button>}
    {pending && <p className="dict-status" role="status">온라인 사전에서 더 찾아보고 있어요…</p>}
    {online?.state === 'limited' && <p className="dict-status" role="status">무료 조회 한도에 도달했어요. 추가 요청을 멈추고 기기 사전만 사용해요.</p>}
    {online?.state === 'offline' && <p className="dict-status" role="status">기기 사전에서 찾은 내용만 표시해요.</p>}
    {online?.state === 'blocked' && <p className="dict-status" role="status">무료 사용량을 확인할 수 없어 기기 사전만 사용해요.</p>}
    {loaded && !pending && !hasMeanings && !examples.length && !roots.length && <div className="panel dict-empty">
      <SearchX size={30} /><h2>‘{term}’ 검색 결과가 없어요.</h2>
      <p>철자를 확인하거나 단어의 기본형으로 검색해 보세요.</p>
      <button className="btn" onClick={() => onCreate(term)}>직접 단어 추가</button>
    </div>}
    {!!examples.length && <Examples pairs={examples} term={term} />}
    {entry.senses.length > 0 && english.length > 0 && <section className="panel dict-block">
      <h3>영영 풀이</h3><Definitions senses={english} term={term} english />
    </section>}
  </>
}

const picks = ['appreciate', 'serendipity', 'run', 'genuine', 'opportunity', 'encourage', 'beautiful', 'light', 'curious', 'dream', 'learn', 'cozy']
const popular = ['appreciate', 'bank', 'happy', 'serendipity', 'look up']

export function Dictionary({ term: value, onTerm, temporary, ...props }: Props) {
  const term = clean(value)
  const [target, setTarget] = useState(props.active)
  const bookId = props.lib.books.find(b => b.id === target)?.id ?? props.lib.books[0].id
  const historyKey = 'vocanote.dictionary.recent.v1'
  const [recent, setRecent] = useState<string[]>(() => temporary ? [] : recentWords(historyKey))
  const [data, setData] = useState<Data>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    void loadData().then(result => { if (alive) setData(result) }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (isEnglish(term) || isKorean(term)) setRecent(items => [term, ...items.filter(x => x !== term)].slice(0, 8))
  }, [term])
  useEffect(() => {
    if (temporary) return
    try {
      if (recent.length) localStorage.setItem(historyKey, JSON.stringify(recent))
      else localStorage.removeItem(historyKey)
    } catch { /* History can remain in memory. */ }
  }, [recent, temporary])
  function choose(q: string) {
    window.speechSynthesis?.cancel()
    onTerm(q); window.scrollTo(0, 0)
  }
  const matches = useMemo(() => isKorean(term) && data ? findMatches(data, term, 40) : [], [term, data])
  const selected = term || picks[Math.floor(Date.now() / 86400000) % picks.length]
  return <div className="dictionary">
    <SearchBox key={term} initial={term} data={data} submit={choose} />
    {!!recent.length && <div className="dict-recent">
      <h2><Clock3 size={15} />최근 검색</h2>
      <div>{recent.map(item => <span key={item}><button onClick={() => choose(item)}>{item}</button>
        <button aria-label={item + ' 검색 기록 삭제'} onClick={() => setRecent(recent.filter(q => q !== item))}><X size={13} /></button></span>)}</div>
      <button onClick={() => { forgetLookups(); setRecent([]) }}>전체 삭제</button>
    </div>}
    {data && !data.expanded && <p className="dict-status" role="status">확장 사전을 불러오지 못해 기본 자료만 표시해요. 새로고침하면 다시 시도해요.</p>}
    {failed && <p className="dict-status" role="status">기기 사전을 불러오지 못했어요. 페이지를 새로고침해 주세요.</p>}
    {!data && !failed ? <p className="dict-status" role="status">사전을 준비하고 있어요…</p> :
      isKorean(term) ? <section className="panel dict-block">
        <h2 className="dict-matches">‘{term}’의 영어 표현</h2>
        {!matches.length && <p>일치하는 뜻이 없어요. 더 짧은 단어로 찾아보세요.</p>}
        {matches.map(word => <button key={word} className="dict-match" onClick={() => choose(word)}>
          <strong>{word}</strong><span>{previewMeaning(data!, word, term)}</span><ChevronRight size={17} />
        </button>)}
      </section> : isEnglish(selected) ?
      <SearchResult key={(term ? 'query-' : 'today-') + selected} {...props} data={data} term={selected}
        bookId={bookId} setBookId={setTarget} onTerm={choose} featured={!term} />
      : <p className="panel dict-empty" role="alert">영어 단어나 한국어 뜻으로 검색해 주세요.</p>}
    {!term && <section className="dict-explore">
      <h2>이런 단어는 어때요?</h2>
      <div>{popular.filter(q => q !== selected).slice(0, 4).map(q =>
        <button key={q} onClick={() => choose(q)}>{q}<ArrowRight size={15} /></button>)}</div>
    </section>}
    <footer className="dict-footer">
      <a href="https://github.com/jhseo1211/open-english-korean-dict" target="_blank" rel="noreferrer">Open English-Korean Dictionary</a>
      <a href="https://kaikki.org/kowiktionary/" target="_blank" rel="noreferrer">한국어 위키낱말사전</a>
      <a href="https://en-word.net/" target="_blank" rel="noreferrer">Open English Wordnet</a>
      <a href="https://freedictionaryapi.com/" target="_blank" rel="noreferrer">FreeDictionaryAPI.com</a>
      <a href={'https://en.wiktionary.org/wiki/' + (isEnglish(selected) ? encodeURIComponent(selected.replaceAll(' ', '_')) : '')} target="_blank" rel="noreferrer">Wiktionary</a>
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
      {location.protocol !== 'file:' && <a href="./dictionary-notices.txt" target="_blank" rel="noreferrer">자료 출처와 변경 내역</a>}
    </footer>
  </div>
}
