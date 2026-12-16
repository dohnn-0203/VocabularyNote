import { useRef, useState } from 'react'
import { BookOpenText, Check, Download, FileUp, Plus, Trash2, X } from 'lucide-react'
import { colors, localDate, newId, normalize, parseLibrary, parts, removeSamples, sensesOf, splitMeanings, type Sense } from './model'
import type { Book, Library, Word } from './model'
import { Enrich } from './dictionary/Enrich'
import { lookupFor, loadData } from './dictionary/lookup'
import { enrichWord, mergeSenses, spelling, withSenses } from './senses'
import { Confirm, Modal } from './ui'

type Close = { onClose: () => void }
export function EditBook({ book, books, onSave, onClose }: Close & {
  book?: Book, books: Book[], onSave: (b: Book) => void,
}) {
  const [name, setName] = useState(book?.name ?? '')
  const [color, setColor] = useState(book?.color ?? books.length % colors.length)
  const exists = books.some(b => b.id !== book?.id && normalize(b.name) === normalize(name))
  return <Modal title={book ? '단어장 수정' : '새 단어장'} onClose={onClose} className="compact">
    <form onSubmit={e => {
      e.preventDefault()
      if (!exists && name.trim()) onSave({ name: name.trim(), color, id: book?.id ?? newId(), sample: false })
    }}>
      <label>단어장 이름<input data-initial-focus="true" required placeholder="예) 매일 외우는 단어" maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
      {exists && <p className="error">이미 사용 중인 이름이에요.</p>}
      <fieldset><legend>표지 색상</legend><div className="palette">{colors.map((c, i) =>
        <button type="button" key={c} aria-label={['보라색', '파란색', '초록색', '주황색', '분홍색', '회색'][i]} aria-pressed={i === color}
          style={{ background: c }} onClick={() => setColor(i)}>{i === color && <Check size={21} />}</button>)}</div></fieldset>
      <button className="btn primary full" disabled={!name.trim() || exists}>{book ? '저장하기' : '만들기'}</button>
    </form>
  </Modal>
}

export type WordPreset = Sense & Pick<Word, 'term' | 'phonetic' | 'senses'> & {
  options?: Pick<Word, 'meaning' | 'part'>[],
}
const blank: Sense = { part: '기타', meaning: '', example: '', translation: '' }

export function EditWord({ word, active, lib, onSave, onClose, prefill, preset }: Close & {
  word?: Word, active: string, lib: Library, onSave: (w: Word) => void, prefill: string, preset?: WordPreset,
}) {
  const { options, ...fields } = preset ?? {}
  const [draft, set] = useState<Word>(() => word ?? {
    ...blank, id: newId(), term: prefill.slice(0, 100), phonetic: '',
    bookId: lib.books.find(b => b.id === active)?.id ?? lib.books[0].id, known: false, starred: active === 'stars', wrong: false,
    ...fields,
  })
  const [rows, setRows] = useState(() => sensesOf(draft))
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const same = lib.words.find(w => w.id !== draft.id && w.bookId === draft.bookId && spelling(w.term) === spelling(draft.term))
  const collision = !!word && !!same && (word.bookId !== draft.bookId || spelling(word.term) !== spelling(draft.term))
  const invalid = collision || loading || !draft.term.trim() || rows.some(s => !splitMeanings(s.meaning).length) ||
    !lib.books.some(b => b.id === draft.bookId)
  function update(i: number, change: Partial<Sense>) {
    setRows(rows.map((row, index) => index === i ? { ...row, ...change } : row))
  }
  async function fill() {
    setLoading(true)
    try {
      const key = spelling(draft.term)
      const entry = lookupFor(key, lib.words.filter(w => spelling(w.term) === key), await loadData())
      if (!entry.senses.length) return setMessage('기기 사전에 없는 단어예요. 직접 뜻을 입력해 주세요.')
      const existing = rows.filter(s => s.meaning.trim() || s.example.trim() || s.translation.trim())
      const next = existing.length === 1 && !draft.senses && existing[0].meaning.trim() ?
        sensesOf(enrichWord({ ...draft, ...existing[0] }, entry)) : mergeSenses(existing, entry.senses)
      setRows(next)
      set(d => ({ ...d, phonetic: d.phonetic || entry.phonetic }))
      setMessage('기기 사전의 뜻을 반영했어요. 저장할 내용을 확인해 주세요.')
    } catch {
      setMessage('기기 사전을 불러오지 못했어요.')
    } finally { setLoading(false) }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (invalid) return
    const senses = rows.map(s => ({ part: s.part, meaning: s.meaning.trim(),
      example: s.example.trim(), translation: s.translation.trim() }))
    const phonetic = draft.phonetic.trim().replace(/^\[|\]$/g, '')
    const entry = { phonetic, senses: mergeSenses([], senses) }
    if (!word && same) {
      onSave(enrichWord(same, entry))
      return
    }
    onSave(withSenses({ ...draft, sample: false, term: draft.term.trim(), phonetic }, entry.senses))
  }
  return <Modal title={word ? '단어 수정' : preset ? '단어장에 담기' : '단어 추가'} onClose={onClose} className="word-editor">
    <form onSubmit={submit}>
      <label>단어장<select value={draft.bookId} onChange={e => set({ ...draft, bookId: e.target.value })}>
        {lib.books.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select></label>
      <fieldset disabled={loading} className="sense-fields">
        <div className="term-fields">
          <label>영어 단어<input value={draft.term} onChange={e => { set({ ...draft, term: e.target.value }); setMessage('') }}
            autoCapitalize="none" data-initial-focus={!draft.term} required maxLength={100} placeholder="예) train" /></label>
          <label>발음 기호 <small>선택</small><input value={draft.phonetic} onChange={e => set({ ...draft, phonetic: e.target.value })}
            maxLength={120} placeholder="예) treɪn" /></label>
        </div>
        <button type="button" className="text-link fill-word" disabled={!draft.term.trim()} onClick={fill}>
          <BookOpenText size={16} />기기 사전에서 채우기
        </button>
        {message && <p className="hint" role="status">{message}</p>}
        {collision && <p className="error">선택한 단어장에 이미 있는 단어예요. 기존 단어를 수정해 주세요.</p>}
        {!word && same && <p className="hint merge-note">이미 담은 단어예요. 기존 뜻과 학습 기록을 유지하고 새 내용만 합쳐요.</p>}
        {word?.originalMeaning !== undefined && <label>이전에 적은 뜻 <small>퀴즈 정답에 포함</small>
          <input value={draft.originalMeaning ?? ''} maxLength={250} onChange={e => set({ ...draft, originalMeaning: e.target.value || undefined })} />
        </label>}
        {options && options.length > 1 && <label>예문에 맞는 뜻 고르기
          <select value={options.findIndex(s => s.meaning === rows[0].meaning && s.part === rows[0].part)}
            onChange={e => {
              const choice = options[Number(e.target.value)]
              if (choice) update(0, { part: choice.part, meaning: choice.meaning })
            }}>
            <option value="-1" disabled>직접 입력한 뜻</option>
            {options.map((s, i) => <option key={i} value={i}>[{s.part}] {s.meaning}</option>)}
          </select>
        </label>}
        {rows.map((s, i) => <fieldset className="edit-sense" key={i} aria-label={'뜻 ' + (i + 1)}>
          <div className="sense-top"><b>뜻 {i + 1}</b>
            {rows.length > 1 && <button type="button" aria-label={(i + 1) + '번 뜻 삭제'}
              onClick={() => setRows(rows.filter((_, index) => index !== i))}><X size={17} />삭제</button>}
          </div>
          <div className="form-pair">
            <label>뜻<input value={s.meaning} onChange={e => update(i, { meaning: e.target.value })}
              required maxLength={250} placeholder="쉼표로 구분해 주세요" /></label>
            <label>품사<select value={s.part} onChange={e => update(i, { part: e.target.value })}>
              {parts.map(p => <option key={p}>{p}</option>)}
            </select></label>
          </div>
          <label>예문 <small>선택</small><textarea value={s.example} onChange={e => update(i, { example: e.target.value })}
            rows={2} maxLength={400} placeholder="영어 예문을 입력하세요" /></label>
          {(s.example || s.translation) && <label>예문 해석 <small>선택</small><textarea value={s.translation} rows={2}
            onChange={e => update(i, { translation: e.target.value })} maxLength={400} placeholder="한국어 해석을 입력하세요" /></label>}
        </fieldset>)}
        <button type="button" className="btn" onClick={() => setRows([...rows, blank])}><Plus size={17} />품사와 뜻 추가</button>
      </fieldset>
      <div className="save-senses"><button className="btn primary full" disabled={invalid}>
        {word ? '저장하기' : same ? '기존 단어에 합치기' : '추가하기'}
      </button></div>
    </form>
  </Modal>
}

export function GoalDialog({ goal, onSave, onClose }: Close & { goal: number, onSave: (goal: number) => void }) {
  const [number, set] = useState(String(goal))
  return <Modal title="하루 목표 설정" onClose={onClose} className="compact">
    <form onSubmit={e => { e.preventDefault(); onSave(Number(number)) }}>
      <label>하루에 학습할 단어 수<input data-initial-focus="true" type="number" inputMode="numeric" required min="1" max="999" value={number} onChange={e => set(e.target.value)} /></label>
      <p className="hint">암기 체크, 카드 학습, 퀴즈로 공부한 단어를 집계해요. 같은 단어는 하루에 한 번만 세요.</p>
      <button className="btn primary full">저장하기</button>
    </form>
  </Modal>
}

export function downloadLibrary(lib: Library) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(lib)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'VocaNote-' + localDate() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function Settings({ lib, cloud, onSave, onClose }: Close & { cloud: boolean, lib: Library, onSave: (lib: Library, replace: boolean) => void }) {
  const [name, setName] = useState(lib.name)
  const [speed, setSpeed] = useState(lib.speed)
  const [error, setError] = useState('')
  const [enrich, setEnrich] = useState(false)
  const [restore, setRestore] = useState<Library>()
  const [clear, setClear] = useState(false)
  const pick = useRef<HTMLInputElement>(null)
  const sampleCount = lib.words.filter(w => w.sample).length
  async function read(file?: File) {
    if (!file) return
    setError('')
    try {
      if (file.size > 5_000_000) throw new Error()
      setRestore(parseLibrary(await file.text()))
    } catch {
      setError('5MB 이하의 올바른 VocaNote 백업 파일을 선택해 주세요.')
    }
  }
  if (enrich) return <Enrich lib={lib} onSave={next => onSave(next, false)} onClose={() => setEnrich(false)} />
  if (restore) return <Confirm title="백업을 불러올까요?" message={`현재 데이터가 백업한 단어장 ${restore.books.length}개, 단어 ${restore.words.length}개와 학습 기록으로 교체돼요.`}
    accept="불러오기" onClose={() => setRestore(undefined)} onAccept={() => onSave(restore, true)} />
  if (clear) return <Confirm title="예시 단어를 지울까요?" message={`예시 단어 ${sampleCount}개와 비게 되는 예시 단어장이 삭제돼요. 직접 추가하거나 수정한 단어와 학습 기록은 유지돼요.`}
    accept="예시 삭제" onClose={() => setClear(false)} onAccept={() => onSave(removeSamples(lib), true)} />
  return <Modal title="내 설정" onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave({ ...lib, name: name.trim(), speed }, false) }}>
      <label>닉네임<input required maxLength={20} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>영어 발음 속도<select value={speed} onChange={e => setSpeed(Number(e.target.value))}>
        <option value="0.75">느리게 (0.75배)</option><option value="1">보통 (1배)</option><option value="1.25">빠르게 (1.25배)</option>
      </select></label>
      <section className="data-tools">
        <h3>단어장 데이터</h3>
        <p className="hint">{cloud ? '로그인한 기기끼리 자동으로 동기화돼요. 백업을 불러오면 서버 내용도 교체돼요. 무료 기간이 끝나기 전에 백업을 저장해 주세요.' : '이 브라우저에 자동으로 저장돼요. 기기를 바꾸거나 브라우저 데이터를 지우기 전에 백업해 주세요.'}</p>
        <div><button className="btn" type="button" onClick={() => downloadLibrary(lib)}><Download size={17} />백업 저장</button>
          <button className="btn" type="button" onClick={() => pick.current?.click()}><FileUp size={17} />불러오기</button></div>
        {!!lib.words.length && <div><button type="button" className="btn" onClick={() => setEnrich(true)}>
          <BookOpenText size={17} />사전 정보 채우기
        </button></div>}
        <input hidden type="file" ref={pick} accept="application/json,.json" onChange={e => { void read(e.target.files?.[0]); e.target.value = '' }} />
        {error && <p className="error" role="alert">{error}</p>}
        {sampleCount > 0 && <button type="button" className="delete-samples" onClick={() => setClear(true)}><Trash2 size={15} />예시 단어 삭제 ({sampleCount}개)</button>}
      </section>
      <button className="btn primary full" disabled={!name.trim()}>설정 저장</button>
    </form>
  </Modal>
}
