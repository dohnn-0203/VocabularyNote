import { useState } from 'react'
import { ArrowDownWideNarrow, BookOpen, BookOpenText, Camera, Check, ChevronDown, EllipsisVertical, Eye, EyeOff, LayoutGrid, List, Pencil, Plus, SearchX, Star, Trash2 } from 'lucide-react'
import { allMeanings, parts, sensesOf, sortNames, type Sense } from './model'
import type { Word, Filter, Sort } from './model'
import { CheckButton, Menu, Speaker } from './ui'

type WordActions = {
  onLookup: (term: string) => void,
  onEdit: (word?: Word) => void, onCheck: (w: Word) => void, onStar: (w: Word) => void, onDelete: (w: Word) => void,
}
type Props = WordActions & {
  onPhoto: () => void,
  words: Word[], total: number, learned: number, filter: Filter, onFilter: (value: Filter) => void,
  sort: Sort, onSort: (sort: Sort) => void, grid: boolean, onGrid: (grid: boolean) => void,
  hide: boolean, onHide: () => void, group: string, searching: boolean,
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

function Summary({ word }: { word: Word }) {
  const rows = sensesOf(word)
  return <>{[...new Set(rows.map(row => row.part))].map(part => {
    const group = rows.filter(s => s.part === part)
    return <Meaning key={part} word={{ ...group[0], meaning: allMeanings(group) || group[0].meaning }} />
  })}
    {word.example && <Example word={word} />}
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

function WordRow({ word: w, hide, onEdit, onLookup, onCheck, onStar, onDelete }: WordActions & { word: Word, hide: boolean }) {
  const [open, setOpen] = useState(false)
  const [reveal, setReveal] = useState(false)
  const title = w.starred ? '즐겨찾기 해제' : '즐겨찾기 추가'
  const concealed = hide && !reveal
  function toggle() {
    if (hide) { setReveal(!reveal); setOpen(!reveal) }
    else setOpen(!open)
  }
  return <li className={'word-row' + (open ? ' expanded' : '')}>
    <button className={'star icon' + (w.starred ? ' starred' : '')} aria-label={w.term + ' ' + title} title={title}
      aria-pressed={w.starred} onClick={() => onStar(w)}><Star size={21} /></button>
    <div className="headword">
      <div className="term-line"><button className="term" lang="en" aria-expanded={open} onClick={toggle}>{w.term}</button>
        <Speaker text={w.term} /></div>
      {w.phonetic && <span className="phonetic" lang="en">[{w.phonetic}]</span>}
    </div>
    <button className="word-info" aria-expanded={open} onClick={toggle}>
      {concealed ? <span className="hidden-meaning"><Eye size={16} />뜻 보기</span> :
        open ? <Details word={w} /> : <Summary word={w} />}
    </button>
    <div className="word-actions">
      <CheckButton known={w.known} term={w.term} toggle={() => onCheck(w)} />
      <Menu label={w.term + ' 더보기'} trigger={<EllipsisVertical size={21} />}>
        <button onClick={() => onLookup(w.term)}><BookOpenText size={16} />사전에서 찾기</button>
        <button onClick={() => onEdit(w)}><Pencil size={16} />단어 수정</button>
        <button className="red" onClick={() => onDelete(w)}><Trash2 size={16} />단어 삭제</button>
      </Menu>
    </div>
    {open && <div className="translation">
      {sensesOf(w).map((s, i) => s.example && <span key={i} className="sense-audio">
        <Speaker text={s.example} label={(i + 1) + '번 예문 듣기'} />{i + 1}번 예문
      </span>)}
      <button className="text-link" onClick={() => onEdit(w)}>편집</button>
    </div>}
  </li>
}

export function WordList(props: Props) {
  const { words, group, searching, hide, total, learned, filter, sort, grid } = props
  const counts = { '전체': total, '미암기': total - learned, '암기 완료': learned }
  const empty = total > 0 ? filter + ' 단어가 없어요.' : searching ? '검색 결과가 없어요.' :
    group === 'stars' ? '별을 누르면 이곳에 단어가 모여요.' : group === 'wrong' ? '퀴즈에서 틀린 단어가 없어요.' : '첫 단어를 추가해 보세요.'
  return <section className="word-section" aria-label="단어 목록">
    <div className="list-heading">
      <h2>단어 목록 <span>{total}</span></h2>
      <div>
        <button className={'btn hide-btn' + (hide ? ' tinted' : '')} aria-pressed={hide} onClick={props.onHide}
          aria-label={hide ? '뜻 보이기' : '뜻 가리기'} title={hide ? '뜻 보이기' : '뜻 가리기'}>
          {hide ? <Eye size={18} /> : <EyeOff size={18} />}<span>{hide ? '뜻 보이기' : '뜻 가리기'}</span>
        </button>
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
      {words.length ? <ul className="words">{words.map(word =>
        <WordRow key={word.id + String(hide)} word={word} hide={hide} onLookup={props.onLookup} onEdit={props.onEdit} onCheck={props.onCheck}
          onStar={props.onStar} onDelete={props.onDelete} />)}</ul> :
        <div className="empty">
          {searching ? <SearchX size={34} /> : <BookOpen size={34} />}<p>{empty}</p>
          {searching && !total && <button className="text-link" onClick={() => props.onLookup('')}>영어사전에서 찾기</button>}
          {total ? <button className="text-link" onClick={() => props.onFilter('전체')}>전체 보기</button>
            : (searching || !['stars', 'wrong'].includes(group)) && <button className="text-link" onClick={() => props.onEdit()}>단어 추가</button>}
        </div>}
    </div>
  </section>
}
