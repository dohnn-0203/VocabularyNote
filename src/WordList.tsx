import { useEffect, useState } from 'react'
import { ArrowDownWideNarrow, BookOpen, BookOpenText, Camera, Check, Copy, FolderInput, ListChecks, ChevronDown, EllipsisVertical, Eye, EyeOff, LayoutGrid, List, Pencil, Plus, SearchX, Star, Trash2 } from 'lucide-react'
import { allMeanings, groups, parts, sensesOf, sortNames, type Sense } from './model'
import { TransferDialog } from './OrganizeDialogs'
import { bookPath, type Transfer } from './organize'
import type { Word, Filter, Sort, Library, Book } from './model'
import { CheckButton, Menu, Speaker } from './ui'

type WordActions = {
  onLookup: (term: string) => void,
  onEdit: (word?: Word) => void, onCheck: (w: Word) => void, onStar: (w: Word) => void, onDelete: (w: Word) => void,
}
type Props = WordActions & {
  onPhoto: () => void,
  words: Word[], total: number, learned: number, filter: Filter, onFilter: (value: Filter) => void,
  sort: Sort, onSort: (sort: Sort) => void, grid: boolean, onGrid: (grid: boolean) => void,
  group: string, query: string, lib: Library, part: string, onPart: (part: string) => void,
  onTransfer: (ids: Set<string>, mode: Transfer, target: Book, create: boolean) => void,
}

export function Meaning({ word }: { word: Sense }) {
  return <span className="definition"><span className={'part part-' + parts.indexOf(word.part)}>{word.part}</span>{word.meaning}</span>
}

export function Example({ word }: { word: Pick<Word, 'term' | 'example'> }) {
  const start = word.example.toLowerCase().indexOf(word.term.toLowerCase())
  const end = start + word.term.length
  return <span lang="en" className="example">{start === -1 ? word.example : <>
    {word.example.slice(0, start)}<strong>{word.example.slice(start, end)}</strong>{word.example.slice(end)}
  </>}</span>
}

function Summary({ word, hideExample }: { word: Word, hideExample: boolean }) {
  const rows = sensesOf(word)
  return <>{[...new Set(rows.map(row => row.part))].map(part => {
    const group = rows.filter(s => s.part === part)
    return <Meaning key={part} word={{ ...group[0], meaning: allMeanings(group) || group[0].meaning }} />
  })}
    {!hideExample && word.example && <Example word={word} />}
  </>
}

export function Details({ word, audio }: { word: Word, audio?: boolean }) {
  return <span className="word-details">{sensesOf(word).map((sense, i) =>
    <span className="sense-detail" key={i}>
      <Meaning word={sense} />
      {sense.example && <span>
        <Example word={{ term: word.term, example: sense.example }} />
        {audio && <Speaker text={sense.example} label={(i + 1) + '번 예문 듣기'} />}
      </span>}
      {sense.translation && <small>{sense.translation}</small>}
    </span>)}</span>
}

type Mask = { english: boolean, meaning: boolean }

function WordRow({ word: w, mask, number, selecting, checked, pick, source, onEdit, onLookup, onCheck, onStar, onDelete }: WordActions & {
  word: Word, mask: Mask, number: number, selecting: boolean, checked: boolean, pick: () => void, source?: string,
}) {
  const [open, setOpen] = useState(false)
  const [showEnglish, setShowEnglish] = useState(false)
  const [showMeaning, setShowMeaning] = useState(false)
  const title = w.starred ? '즐겨찾기 해제' : '즐겨찾기 추가'
  const hiddenTerm = mask.english && !showEnglish
  const hiddenMeaning = mask.meaning && !showMeaning
  const label = hiddenTerm ? number + '번 단어' : w.term
  const details = open && !hiddenTerm && !hiddenMeaning
  function toggleTerm() {
    if (selecting) return pick()
    if (!mask.english) return toggleMeaning()
    setShowEnglish(!showEnglish)
    setOpen(false)
  }
  function toggleMeaning() {
    if (selecting) return pick()
    if (mask.meaning) {
      setShowMeaning(!showMeaning)
      setOpen(!showMeaning)
    } else if (hiddenTerm) setShowEnglish(true)
    else setOpen(!open)
  }
  return <li className={'word-row' + (details ? ' expanded' : '') + (checked ? ' picked' : '')}>
    {selecting ? <label className="select-word"><input type="checkbox" checked={checked} aria-label={label + ' 선택'} onChange={pick} /></label>
      : <button className={'star icon' + (w.starred ? ' starred' : '')} aria-label={label + ' ' + title} title={title}
        aria-pressed={w.starred} onClick={() => onStar(w)}><Star size={21} /></button>}
    <div className="headword">
      {source && <small className="word-source">{source}</small>}
      <div className="term-line">
        {hiddenTerm ? <button className="hidden-meaning" onClick={toggleTerm}><Eye size={16} />영어 보기</button> :
          <><button className="term" lang="en" aria-expanded={mask.english ? showEnglish : details} onClick={toggleTerm}>{w.term}</button>
            {!selecting && <Speaker text={w.term} />}</>}
      </div>
      {!hiddenTerm && w.phonetic && <span className="phonetic" lang="en">[{w.phonetic}]</span>}
    </div>
    <button className="word-info" aria-expanded={details} onClick={toggleMeaning}>
      {hiddenMeaning ? <span className="hidden-meaning"><Eye size={16} />뜻 보기</span> :
        details ? <Details word={w} /> : <Summary word={w} hideExample={hiddenTerm} />}
    </button>
    {!selecting && <div className="word-actions">
      <CheckButton known={w.known} term={label} toggle={() => onCheck(w)} />
      <Menu label={label + ' 더보기'} trigger={<EllipsisVertical size={21} />}>
        <button onClick={() => onLookup(w.term)}><BookOpenText size={16} />사전에서 찾기</button>
        <button onClick={() => onEdit(w)}><Pencil size={16} />단어 수정</button>
        <button className="red" onClick={() => onDelete(w)}><Trash2 size={16} />단어 삭제</button>
      </Menu>
    </div>}
    {details && !selecting && <div className="translation">
      {sensesOf(w).map((s, i) => s.example && <span key={i} className="sense-audio">
        <Speaker text={s.example} label={(i + 1) + '번 예문 듣기'} />{i + 1}번 예문
      </span>)}
      <button className="text-link" onClick={() => onEdit(w)}>편집</button>
    </div>}
  </li>
}

export function WordList(props: Props) {
  const { words, group, query, total, learned, filter, sort, grid, lib, part } = props
  const [mask, setMask] = useState<Mask>({ english: false, meaning: false })
  const [picks, setPicks] = useState<Set<string>>()
  const [transfer, setTransfer] = useState<{ mode: Transfer, ids: Set<string> }>()
  const searching = !!query
  const selected = new Set(words.filter(w => picks?.has(w.id)).map(w => w.id))
  const all = !!words.length && selected.size === words.length
  const sources = new Map(lib.books.map(b => [b.id, bookPath(lib, b)]))
  function stop() { setPicks(undefined); setTransfer(undefined) }
  useEffect(stop, [query, part, filter])
  function pick(id: string) {
    const next = new Set(selected)
    if (!next.delete(id)) next.add(id)
    setPicks(next)
  }
  function maskButton(side: keyof Mask, label: string) {
    return <button type="button" aria-pressed={mask[side]} onClick={() => setMask({ ...mask, [side]: !mask[side] })}>
      {mask[side] ? <Eye size={16} /> : <EyeOff size={16} />}{label} {mask[side] ? '보이기' : '가리기'}
    </button>
  }
  const counts = { '전체': total, '미암기': total - learned, '암기 완료': learned }
  const empty = part ? '선택한 조건에 맞는 단어가 없어요.' : total > 0 ? filter + ' 단어가 없어요.' : searching ? '검색 결과가 없어요.' :
    group === 'stars' ? '별을 누르면 이곳에 단어가 모여요.' : group === 'wrong' ? '퀴즈에서 틀린 단어가 없어요.' : '첫 단어를 추가해 보세요.'
  return <section className="word-section" aria-label="단어 목록">
    <div className="list-heading">
      <h2>단어 목록 <span>{total}</span></h2>
      <div>
        <button className="btn photo-btn" aria-label="사진으로 추가" title="사진으로 추가" onClick={props.onPhoto}>
          <Camera size={19} /><span>사진으로 추가</span>
        </button>
        <button className="btn primary add-btn" onClick={() => props.onEdit()}><Plus size={20} strokeWidth={2.35} />단어 추가</button>
      </div>
    </div>
    <div className={'list-box panel' + (grid ? ' grid-view' : '')}>
      <div className="toolbar">
        <div className="tabs">{(Object.keys(counts) as Filter[]).map(item =>
          <button key={item} aria-pressed={filter === item} onClick={() => props.onFilter(item)}>{item}
            <span>{counts[item]}</span>
          </button>)}</div>
        <div className="view-options">
          <Menu label={'정렬 ' + sort} trigger={<><ArrowDownWideNarrow size={17} /><span>{sort}</span><ChevronDown size={15} /></>} buttonClass="sort">
            {sortNames.map(s => <button key={s} onClick={() => props.onSort(s)} className={s === sort ? 'selected' : ''}>
              {s}{s === sort && <Check size={16} />}</button>)}
          </Menu>
          <i />
          <button className="icon" aria-label="목록 보기" aria-pressed={!grid} onClick={() => props.onGrid(false)}><List size={21} /></button>
          <button className="icon" aria-label="격자 보기" aria-pressed={grid} onClick={() => props.onGrid(true)}><LayoutGrid size={19} /></button>
        </div>
      </div>
      {picks ? <div className="bulk-bar">
        <label><input type="checkbox" aria-label="전체 선택" checked={all} onChange={() => setPicks(new Set(all ? [] : words.map(w => w.id)))} />
          전체 선택 <b>{selected.size}</b></label>
        <button onClick={() => setTransfer({ mode: 'move', ids: selected })} disabled={!selected.size}><FolderInput size={17} />이동</button>
        <button onClick={() => setTransfer({ mode: 'copy', ids: selected })} disabled={!selected.size}><Copy size={16} />복사</button>
        <button onClick={stop}>취소</button>
      </div> : <div className="word-tools">
        <select aria-label="품사 필터" value={part} onChange={e => props.onPart(e.target.value)}>
          <option value="">전체 품사</option>
          {parts.map(p => <option key={p}>{p}</option>)}
        </select>
        {maskButton('english', '영어')}
        {maskButton('meaning', '뜻')}
        <button onClick={() => setPicks(new Set())} disabled={!words.length} aria-label="단어 선택">
          <ListChecks size={17} />선택</button>
      </div>}
      {words.length ? <ul className={'words' + (picks ? ' selecting' : '')}>{words.map((word, i) =>
        <WordRow key={[word.id, mask.english, mask.meaning, !!picks].join(':')} word={word} mask={mask} number={i + 1}
          selecting={!!picks} checked={selected.has(word.id)} pick={() => pick(word.id)}
          source={searching || group in groups ? sources.get(word.bookId) : undefined}
          onLookup={props.onLookup} onEdit={props.onEdit} onCheck={props.onCheck} onStar={props.onStar} onDelete={props.onDelete} />)}</ul> :
        <div className="empty">
          {searching ? <SearchX size={34} /> : <BookOpen size={34} />}<p>{empty}</p>
          {searching && !total && !part && <button className="text-link" onClick={() => props.onLookup('')}>영어사전에서 찾기</button>}
          {total || part ? <button className="text-link" onClick={() => { props.onFilter('전체'); props.onPart('') }}>전체 보기</button>
            : (searching || !['stars', 'wrong'].includes(group)) && <button className="text-link" onClick={() => props.onEdit()}>단어 추가</button>}
        </div>}
    </div>
    {transfer && <TransferDialog lib={lib} mode={transfer.mode} ids={transfer.ids} onClose={() => setTransfer(undefined)}
      onSubmit={(destination, create) => { props.onTransfer(transfer.ids, transfer.mode, destination, create); stop() }} />}
  </section>
}
