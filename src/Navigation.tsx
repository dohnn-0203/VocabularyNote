import { useEffect, useRef } from 'react'
import { BookOpen, BookOpenText, ChartNoAxesColumn, ChevronDown, CircleHelp, Ellipsis, FileX2, Layers, Menu as MenuIcon, Pencil, Plus, Search, Settings2, Star, Trash2, X } from 'lucide-react'
import type { Book, Library, Word } from './model'
import { groups, inGroup } from './model'
import { BookIcon, GoalIcon, Menu } from './ui'

export type Page = 'books' | 'dictionary' | 'history'
type HeaderProps = {
  account: React.ReactNode, demo: boolean,
  page: Page, showPage: (page: Page) => void, onQuiz: () => void,
  onMenu: () => void, settings: () => void, name: string, search: string, onSearch: (query: string) => void,
  searching: boolean, setSearching: (visible: boolean) => void,
}
export function Header({ account, demo, page, showPage, onQuiz, onMenu, settings, name, search, onSearch, searching, setSearching }: HeaderProps) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey) return
      if (page === 'dictionary') {
        if (e.key === '/' && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault(); document.getElementById('dictionary-input')?.focus()
        }
        return
      }
      if (e.key === '/' && document.activeElement !== input.current) {
        e.preventDefault(); setSearching(true); input.current?.focus()
      }
      if (e.key === 'Escape') { setSearching(false); onSearch(''); input.current?.blur() }
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [setSearching, onSearch, page])
  useEffect(() => { if (searching) input.current?.focus() }, [searching])
  return <header className="site-header">
    <div className={'container topbar' + (searching ? ' searching' : '')}>
      <button className="icon mobile-menu" onClick={onMenu} aria-label="단어장 목록 열기"><MenuIcon /></button>
      <button className="brand" onClick={() => showPage('books')}><img src="./logo.svg" width="38" height="38" alt="" />VocaNote</button>
      <nav>
        <button className={page === 'books' ? 'current' : ''} onClick={() => showPage('books')}><BookOpen />내 단어장</button>
        <button className={page === 'dictionary' ? 'current' : ''} onClick={() => showPage('dictionary')}><BookOpenText />영어사전</button>
        <button onClick={onQuiz}><CircleHelp />퀴즈</button>
        <button className={page === 'history' ? 'current' : ''} onClick={() => showPage('history')}><ChartNoAxesColumn />학습 기록</button>
      </nav>
      {page === 'dictionary' ? <div style={{flex: 1}} /> : <><div className="search-field">
        <Search size={20} />
        <input ref={input} aria-label="단어 검색" placeholder="단어 검색" value={search} type="text" inputMode="search"
          onChange={e => onSearch(e.target.value)} />
        {search || searching ? <button className="icon" aria-label="검색 닫기" onClick={() => { onSearch(''); setSearching(false) }}><X size={18} /></button> : <kbd>/</kbd>}
      </div>
      <button className="icon mobile-search" onClick={() => setSearching(true)} aria-label="단어 검색 열기"><Search size={22} /></button></>}
      <Menu label="프로필 메뉴" buttonClass="profile" className="profile-menu" trigger={<><span className="avatar"><img src="./duck.webp" alt="" /></span><ChevronDown size={16} /></>}>
        <div className="profile-name">{demo ? '로그인 전' : name + '님'}</div>
        {!demo && <button onClick={settings}><Settings2 size={17} />설정 및 백업</button>}
        {demo && <button onClick={() => showPage('history')}><ChartNoAxesColumn size={17} />학습 기록</button>}
        {account}
      </Menu>
    </div>
  </header>
}

export function Sidebar({ lib, group, choose, createBook, editGoal, count }: {
  lib: Library, group: string, choose: (id: string) => void, createBook: () => void,
  editGoal: () => void, count: number,
}) {
  const icons = [<Layers />, <Star />, <FileX2 />]
  function item(id: string, label: string, icon: React.ReactNode) {
    return <button key={id} className={'nav-item nav-' + id} aria-current={id === group ? 'page' : undefined} onClick={() => choose(id)}>
      {icon}<span title={label}>{label}</span><small>{lib.words.filter(w => inGroup(w, id)).length}</small>
    </button>
  }
  return <aside>
    <section className="panel library">
      <div className="collections">{Object.entries(groups).map(([id, name], i) => item(id, name, icons[i]))}</div>
      <div className="books-header"><h2>내 단어장</h2><button className="icon" title="새 단어장" aria-label="새 단어장" onClick={createBook}><Plus size={20} /></button></div>
      <div className="notebooks">{lib.books.map(b => item(b.id, b.name, <BookIcon color={b.color} />))}</div>
    </section>
    <section className="panel goal">
      <div className="goal-top"><h2>오늘의 목표</h2><button className="icon" aria-label="하루 목표 설정" title="하루 목표 설정" onClick={editGoal}><Pencil size={16} /></button></div>
      <div className="goal-info"><GoalIcon /><div><strong>{count}</strong> / {lib.goal} 단어
        <div className="track"><div style={{ width: Math.min(100, count / lib.goal * 100) + '%' }} /></div></div>
      </div>
      <p>{count < lib.goal ? <>목표까지 <b>{lib.goal - count}개</b> 남았어요!</> : '오늘의 목표를 달성했어요!'}</p>
    </section>
  </aside>
}

function CardIcon() {
  return <svg width="20" height="20" stroke="currentColor" fill="none" strokeWidth="1.85" viewBox="0 0 24 24" aria-hidden>
    <rect x="7.5" y="4" width="12.5" height="16.5" rx="2.3" transform="rotate(12 14 12)" />
    <path d="M4.9 6.2a2 2 0 0 0-2 2.2l.8 10.4a2 2 0 0 0 2.2 1.9l2.3-.2" strokeLinecap="round"/>
  </svg>
}

function Sky() {
  return <div className="sky" aria-hidden>
    <svg className="flight" viewBox="0 0 240 125" fill="none">
      <path d="M1 97C83 123 119 60 104 51c-16-10-44 43 12 32 29-6 46-24 69-48"
        stroke="white" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round" />
      <path d="M164 25 226 6l-29 47-9-19z" fill="white" /><path d="M188 34 226 6l-43 25-5 16z" fill="#b3aff7" /><path d="m188 34-10 13 14-6z" fill="#d3d4ff" />
    </svg>
    <svg className="twinkles" viewBox="0 0 400 200" fill="white">
      <path d="M117 35q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M347 75q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M72 134q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8"/>
      <circle cx="154" cy="22" r="2.7"/><circle cx="323" cy="48" r="3.4"/><circle cx="374" cy="122" r="2.8"/>
    </svg>
    <img className="mascot" src="./duck.webp" alt="" width="330" height="220" />
  </div>
}

export function Hero({ title, book, total, learned, edit, remove, onCards, onQuiz, words }: {
  title: string, book?: Book, total: number, learned: number, edit: () => void, remove: () => void,
  onCards: () => void, onQuiz: () => void, words: Word[],
}) {
  const percent = total ? Math.round(learned / total * 100) : 0
  return <section className="hero">
    <Sky />
    <div className="hero-content">
      <div className="hero-title"><h1 title={title}>{title}</h1>
        {book && <Menu label="단어장 관리" className="book-menu" trigger={<Ellipsis size={23} />}>
          <button onClick={edit}><Pencil size={16} />단어장 수정</button>
          <button onClick={remove} className="red"><Trash2 size={16} />단어장 삭제</button>
        </Menu>}
      </div>
      <div className="progress-title"><span>암기 진행률</span><span><b>{learned}</b> / {total}</span></div>
      <div className="hero-meter"><div className="track"><div style={{ width: percent + '%' }} /></div><strong>{percent}%</strong></div>
      <div className="hero-actions">
        <button className="btn primary" onClick={onCards} disabled={!words.length}><CardIcon />카드 학습</button>
        <button className="btn" onClick={onQuiz} disabled={!words.length}><CircleHelp size={19} />퀴즈 풀기</button>
      </div>
    </div>
  </section>
}
