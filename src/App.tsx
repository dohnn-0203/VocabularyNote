import { useEffect, useState, useSyncExternalStore } from 'react'
import { AccountBar, ProfileAccount } from './cloud/Account'
import { AdminPanel } from './cloud/AdminPanel'
import type { OpenLogin } from './cloud/members'
import { canConnect } from './cloud/connection'
import type { Session as CloudSession } from './cloud/auth'
import { createPortal } from 'react-dom'
import { ArrowUp } from 'lucide-react'
import type { Book, Filter, Folder, Library, Sort, Word } from './model'
import { byPart, moveBook, removeFolder, saveFolder, transferPlan, transferWords, type Transfer } from './organize'
import { EditFolder } from './OrganizeDialogs'
import { emptyLibrary, filterWords, groups, key, localDate, parseLibrary, record, removeBook, selectWords, shuffle } from './model'
import { questionsFor, reviseGrade, type QuizMode } from './quiz'
import { Confirm, Feedback, Modal } from './ui'
import { Header, Hero, Sidebar, type Page } from './Navigation'
import { Dictionary } from './dictionary/Dictionary'
import { WordList } from './WordList'
import { PhotoImport } from './photo/PhotoImport'
import { EditBook, EditWord, GoalDialog, Settings } from './Editors'
import { QuizOptions, Study } from './Study'
import type { Session } from './Study'
import { History } from './History'
import { version } from '../package.json'

type Dialog =
  | { type: 'drawer' | 'settings' | 'goal' | 'admin' | 'photo' }
  | { type: 'quiz', current?: Word[] }
  | { type: 'editWord', word?: Word, term?: string }
  | { type: 'editBook', book?: Book, folderId?: string }
  | { type: 'editFolder', folder?: Folder }
  | { type: 'deleteBook', book: Book }
  | { type: 'deleteWord', word: Word }
  | { type: 'study', session: Session }

function initial(session?: CloudSession) {
  if (canConnect) {
    const lib = session?.sync.snapshot().library ?? emptyLibrary()
    return { lib, active: lib.books[0].id, grid: false, error: false }
  }
  try {
    const json = localStorage.getItem(key)
    const lib = json ? parseLibrary(json) : emptyLibrary()
    const last = localStorage.getItem(key + '.active') ?? ''
    const active = lib.books.some(b => b.id === last) || Object.hasOwn(groups, last) ? last : lib.books[0].id
    return { lib, active, grid: localStorage.getItem(key + '.grid') === 'true', error: false }
  } catch {
    const lib = emptyLibrary()
    return { lib, active: lib.books[0].id, grid: false, error: true }
  }
}

function BackToTop() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 560)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return visible ? <button className="icon to-top" onClick={() => window.scrollTo(0, 0)} aria-label="맨 위로"><ArrowUp size={20} /></button> : null
}

const idleSubscribe = () => () => {}
const emptySnapshot = () => undefined
const currentPage = (): Page => location.hash === '#dictionary' ? 'dictionary' : location.hash === '#history' ? 'history' : 'books'

export function App({ session, onLogin }: { session?: CloudSession, onLogin: OpenLogin }) {
  const [start] = useState(() => initial(session))
  const [local, setLocal] = useState(start.lib)
  const cloud = useSyncExternalStore(session?.sync.subscribe ?? idleSubscribe, session?.sync.snapshot ?? emptySnapshot)
  const lib = cloud?.library ?? local
  const setLib = session?.sync.change ?? setLocal
  const [group, setGroup] = useState(start.active)
  const [grid, setGrid] = useState(start.grid)
  const [blocked, setBlocked] = useState(start.error)
  const [error, setError] = useState('')
  const guest = canConnect && !session
  const [activePage, setPage] = useState(currentPage)
  const page = guest ? 'dictionary' : activePage
  const [lookup, setLookup] = useState('')
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const [filter, setFilter] = useState<Filter>('전체')
  const [sort, setSort] = useState<Sort>('최신순')
  const [order, setOrder] = useState<string[]>([])
  const [part, setPart] = useState('')
  const [dialog, setDialog] = useState<Dialog>()
  const [toast, setToast] = useState<{ text: string }>()
  const [date, setDate] = useState(() => localDate())
  const notify = (text: string) => setToast({ text })
  function close() {
    window.speechSynthesis?.cancel()
    setDialog(undefined)
  }
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2400)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    const timer = setInterval(() => setDate(localDate()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (canConnect || blocked) return
    try {
      localStorage.setItem(key, JSON.stringify(lib))
      localStorage.setItem(key + '.active', group)
      localStorage.setItem(key + '.grid', String(grid))
      setError('')
    } catch {
      setError('저장 공간이 부족하거나 차단되어 변경 사항을 저장하지 못했어요. 설정에서 파일로 백업해 주세요.')
    }
  }, [lib, group, grid, blocked])
  useEffect(() => {
    if (canConnect) return
    function sync(event: StorageEvent) {
      if (event.key !== key || !event.newValue) return
      try {
        const next = parseLibrary(event.newValue)
        setLocal(next)
        setGroup(current => Object.hasOwn(groups, current) || next.books.some(b => b.id === current) ? current : next.books[0].id)
        setDialog(undefined)
        setToast({ text: '다른 탭에서 변경한 내용을 불러왔어요.' })
      } catch { setBlocked(true) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    if (!Object.hasOwn(groups, group) && !lib.books.some(b => b.id === group)) setGroup(lib.books[0].id)
  }, [group, lib.books])
  const query = search.trim()
  const book = !query ? lib.books.find(b => b.id === group) : undefined
  const title = query ? '“' + query + '” 검색 결과' : book?.name ?? groups[group]
  const selected = selectWords(lib.words, group, query)
  const learned = selected.filter(w => w.known).length
  const matching = byPart(selected, part)
  const visible = filterWords(matching, filter, sort, order)
  function changeSort(sort: Sort) {
    setSort(sort)
    if (sort === '무작위순') setOrder(shuffle(lib.words.map(w => w.id)))
  }
  function resetPage(next: Page) {
    setPage(next); setSearch(''); setSearching(false); setFilter('전체'); setPart('')
    close(); window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (guest) return
    const navigate = () => resetPage(currentPage())
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [guest])
  function showPage(next: Page) {
    if (guest && next !== 'dictionary') {
      close()
      location.hash = next
      return
    }
    if (next !== currentPage()) location.hash = next === 'books' ? '' : next
    resetPage(next)
  }
  function choose(id: string) {
    setGroup(id); showPage('books')
  }
  function handleSearch(value: string) {
    setSearch(value); setFilter('전체'); setPart('')
    if (value && page !== 'books') {
      window.history.replaceState(null, '', location.pathname + location.search)
      setPage('books')
    }
    if (value) window.scrollTo(0, 0)
  }
  function quiz(words: Word[], limit: number, config: QuizMode) {
    if (words.length) setDialog({ type: 'study', session: { mode: 'quiz', config, items: questionsFor(words, lib.words, limit, config) } })
  }
  function saveBook(draft: Book) {
    const existed = lib.books.some(b => b.id === draft.id)
    setLib({ ...lib, books: existed ? lib.books.map(b => b.id === draft.id ? draft : b) : [...lib.books, draft] })
    choose(draft.id); notify(existed ? '단어장을 수정했어요.' : '새 단어장을 만들었어요.')
  }
  function transfer(ids: Set<string>, mode: Transfer, destination: Book, create: boolean) {
    const base = create ? { ...lib, books: [...lib.books, destination] } : lib
    const next = transferWords(base, ids, destination.id, mode)
    if (base === next) return
    const count = transferPlan(lib.words, ids, destination.id).ready.length
    setLib(next)
    choose(destination.id)
    setSort('최신순')
    notify('단어 ' + count + '개를 ‘' + destination.name + '’에 ' + (mode === 'move' ? '옮겼어요.' : '복사했어요.'))
  }
  function saveWord(w: Word) {
    const existing = lib.words.find(row => row.id === w.id)
    if (existing === w) { close(); notify('이미 같은 내용이 저장되어 있어요.'); return }
    const words = existing ? lib.words.map(row => row.id === w.id ? w : row) : [w, ...lib.words]
    setLib({ ...lib, words })
    if (page === 'dictionary') {
      setGroup(w.bookId); setSort('최신순'); close()
      notify('‘' + lib.books.find(b => b.id === w.bookId)?.name + '’에 담았어요.')
      return
    }
    if (!existing || existing.bookId !== w.bookId) { choose(w.bookId); setSort('최신순') }
    else close()
    notify(existing ? '단어를 수정했어요.' : '단어를 추가했어요.')
  }
  function deleteBook(b: Book) {
    const next = removeBook(lib, b.id)
    if (next === lib) { close(); return }
    setLib(next)
    if (b.id === group && !query && page === 'books') {
      const index = lib.books.findIndex(item => item.id === b.id)
      choose(next.books[Math.min(index, next.books.length - 1)].id)
    } else close()
    notify('단어장을 삭제했어요.')
  }
  function openGoal() {
    if (guest) showPage('history')
    else setDialog({ type: 'goal' })
  }
  function settings() { setDialog({ type: 'settings' }) }
  function answer(word: Word, success: boolean, mode: 'quiz' | 'cards' | 'check', day = localDate()) {
    setDate(day)
    setLib(prev => record(prev, word.id, success, mode, day))
  }
  function replaceLibrary(next: Library, replace: boolean) {
    setLib(next)
    if (replace) { setBlocked(false); choose(next.books[0].id) }
    close(); notify('저장했어요.')
  }
  const sidebar = <Sidebar lib={lib} group={query || page !== 'books' ? '' : group} choose={choose} count={lib.days[date]?.studied.length ?? 0}
    createBook={folderId => guest ? showPage('books') : setDialog({ type: 'editBook', folderId })}
    editFolder={folder => guest ? showPage('books') : setDialog({ type: 'editFolder', folder })}
    reorder={(id, position) => {
      if (guest) return
      const next = moveBook(lib, id, position)
      if (next !== lib) setLib(next)
    }} editGoal={openGoal} />
  return <Feedback.Provider value={{ speed: lib.speed, notify }}>
    <Header account={<ProfileAccount session={session} onLogin={onLogin} onAdmin={() => setDialog({type:'admin'})} />} demo={guest} name={lib.name} page={page} showPage={showPage} onQuiz={() => setDialog({ type: 'quiz' })}
      onMenu={() => setDialog({ type: 'drawer' })} settings={settings} search={search} onSearch={handleSearch}
      searching={searching} setSearching={setSearching} />
    {(blocked || error) && <div className="save-warning" role="alert">
      {error || '저장된 데이터를 읽을 수 없어 임시로 열었어요. 설정에서 백업을 불러올 수 있어요.'}
      <button onClick={settings}>설정 열기</button>
    </div>}
    <div className="container layout">
      {sidebar}
      <main>
        <AccountBar session={session} onLogin={onLogin} />
        {page === 'dictionary' ? <Dictionary term={lookup} onTerm={setLookup} lib={lib} temporary={guest || !!session?.member}
          active={group} onSave={saveWord} onCreate={term => setDialog({ type: 'editWord', term })} onBook={choose} />
        : page === 'history' ? <History lib={lib} editGoal={openGoal} /> : <>
          <Hero book={book} title={title} total={selected.length} learned={learned} words={visible}
            edit={() => setDialog({ type: 'editBook', book })} remove={() => book && setDialog({ type: 'deleteBook', book })}
            onCards={() => setDialog({ type: 'study', session: { mode: 'cards', words: visible } })}
            onQuiz={() => setDialog({ type: 'quiz', current: visible })} />
          <WordList key={group} lib={lib} words={visible} total={matching.length} learned={matching.filter(w => w.known).length}
            part={part} onPart={setPart} filter={filter} onFilter={setFilter} onTransfer={transfer}
            onPhoto={() => setDialog({ type: 'photo' })}
            onLookup={term => { setLookup(term || query); showPage('dictionary') }}
            sort={sort} onSort={changeSort} grid={grid} onGrid={setGrid}
            group={group} query={query} onEdit={word => setDialog({ type: 'editWord', word })}
            onCheck={w => w.known ? setLib({ ...lib, words: lib.words.map(x => x.id === w.id ? { ...x, known: false } : x) }) : answer(w, true, 'check')}
            onStar={w => setLib({ ...lib, words: lib.words.map(x => x.id === w.id ? { ...x, starred: !w.starred } : x) })}
            onDelete={word => setDialog({ type: 'deleteWord', word })} />
        </>}
      </main>
    </div>
    <footer className="site-version">VocaNote v{version}</footer>
    <BackToTop />
    {dialog?.type === 'admin' && session?.admin && <AdminPanel access={session.admin} onClose={close} />}
    {dialog?.type === 'drawer' && <Modal title="단어장 목록" onClose={close} className="drawer">{sidebar}</Modal>}
    {dialog?.type === 'settings' && <Settings cloud={!!session} lib={lib} onSave={replaceLibrary} onClose={close} />}
    {dialog?.type === 'goal' && <GoalDialog goal={lib.goal} onSave={goal => { setLib({ ...lib, goal }); close() }} onClose={close} />}
    {dialog?.type === 'editBook' && <EditBook book={dialog.book} lib={lib} folderId={dialog.folderId} onSave={saveBook} onClose={close} />}
    {dialog?.type === 'editFolder' && <EditFolder lib={lib} folder={dialog.folder}
      onClose={close} onSave={(folder, ids) => {
        setLib(saveFolder(lib, folder, ids))
        close()
        notify(dialog.folder ? '폴더를 수정했어요.' : '새 폴더를 만들었어요.')
      }} onRemove={id => {
        setLib(removeFolder(lib, id))
        close()
        notify('폴더만 삭제했어요. 단어장은 그대로 남아 있어요.')
      }} />}
    {dialog?.type === 'photo' && !guest && <PhotoImport lib={lib} active={group} onClose={close} onSave={words => {
      setLib({ ...lib, words: [...words, ...lib.words] })
      choose(words[0].bookId)
      setSort('최신순')
      notify('단어 ' + words.length + '개를 추가했어요.')
    }} />}
    {dialog?.type === 'editWord' && <EditWord word={dialog.word} active={group} lib={lib} onSave={saveWord} onClose={close} prefill={dialog.term ?? query} />}
    {dialog?.type === 'deleteBook' && <Confirm title="단어장을 삭제할까요?" accept="삭제" onClose={close}
      message={`‘${dialog.book.name}’ 단어장(단어 ${lib.words.filter(w => w.bookId === dialog.book.id).length}개)을 삭제하면 되돌릴 수 없어요.` +
        (lib.books.length === 1 ? ' 마지막 단어장이므로 빈 ‘내 단어장’이 새로 생겨요.' : '')}
      onAccept={() => deleteBook(dialog.book)} />}
    {dialog?.type === 'deleteWord' && <Confirm title="단어를 삭제할까요?" accept="삭제" onClose={close}
      message={`‘${dialog.word.term}’ 단어가 단어장에서 삭제돼요.`} onAccept={() => {
        setLib({ ...lib, words: lib.words.filter(w => w.id !== dialog.word.id) }); close(); notify('단어를 삭제했어요.')
      }} />}
    {dialog?.type === 'quiz' && <QuizOptions lib={lib} group={group} current={dialog.current} onStart={quiz} onClose={close} />}
    {dialog?.type === 'study' && <Study session={dialog.session} pool={lib.words} onClose={close}
      onAnswer={(word, success, day) => answer(word, success, dialog.session.mode, day)}
      onRevise={(word, day, before, after) => setLib(prev => reviseGrade(prev, word, day, before, after))} />}
    {toast && createPortal(<div className="toast" role="status">{toast.text}</div>,
      (dialog && document.querySelector('dialog[open]')) ?? document.body)}
  </Feedback.Provider>
}
