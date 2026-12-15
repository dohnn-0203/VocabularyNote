import { useRef, useState } from 'react'
import { Check, Download, FileUp, Trash2 } from 'lucide-react'
import { colors, localDate, newId, normalize, parseLibrary, parts, removeSamples } from './model'
import type { Book, Library, Word } from './model'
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

export type WordPreset = Pick<Word, 'term' | 'part' | 'meaning' | 'phonetic' | 'example' | 'translation'> & {
  options?: Pick<Word, 'meaning' | 'part'>[],
}
export function EditWord({ word, active, lib, onSave, onClose, prefill, preset }: Close & {
  word?: Word, active: string, lib: Library, onSave: (w: Word) => void, prefill: string, preset?: WordPreset,
}) {
  const { options, ...fields } = preset ?? {}
  const [draft, set] = useState<Word>(() => word ?? {
    id: newId(), term: prefill.slice(0, 100), part: '명사', meaning: '', phonetic: '', example: '', translation: '',
    bookId: lib.books.find(b => b.id === active)?.id ?? lib.books[0].id, known: false, starred: active === 'stars', wrong: false,
    ...fields,
  })
  const exists = lib.words.some(w => w.id !== draft.id && w.bookId === draft.bookId &&
    normalize(w.term) === normalize(draft.term) && normalize(w.meaning) === normalize(draft.meaning))
  const invalid = !draft.term.trim() || !draft.meaning.trim() || exists || !lib.books.some(b => b.id === draft.bookId)
  function field(key: keyof Word) {
    return {
      value: String(draft[key]),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set({ ...draft, [key]: e.target.value }),
    }
  }
  return <Modal title={word ? '단어 수정' : preset ? '단어장에 담기' : '단어 추가'} onClose={onClose}>
    <form onSubmit={e => {
      e.preventDefault()
      if (!invalid) onSave({ ...draft, sample: false, term: draft.term.trim(), meaning: draft.meaning.trim(),
        phonetic: draft.phonetic.trim().replace(/^\[|\]$/g, ''), example: draft.example.trim(), translation: draft.translation.trim() })
    }}>
      <label>단어장<select {...field('bookId')}>{lib.books.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <div className="form-pair">
        <label>영어 단어<input {...field('term')} autoCapitalize="none" data-initial-focus={!draft.term} required maxLength={100} placeholder="예) discover" /></label>
        <label>품사<select {...field('part')}>{parts.map(p => <option key={p}>{p}</option>)}</select></label>
      </div>
      <label>뜻<input {...field('meaning')} data-initial-focus={!!draft.term && !preset} required maxLength={250} placeholder="예) 발견하다" /></label>
      {options && options.length > 1 && <label>예문에 맞는 뜻 고르기
        <select value={options.findIndex(s => s.meaning === draft.meaning && s.part === draft.part)}
          onChange={e => {
            const choice = options[Number(e.target.value)]
            if (choice) set({ ...draft, part: choice.part, meaning: choice.meaning })
          }}>
          <option value="-1" disabled>직접 입력한 뜻</option>
          {options.map((s, i) => <option key={i} value={i}>[{s.part}] {s.meaning}</option>)}
        </select>
      </label>}
      {exists && <p className="error">이 단어장에 같은 단어와 뜻이 저장되어 있어요.</p>}
      <label>발음 기호 <small>선택</small><input {...field('phonetic')} maxLength={120} placeholder="예) dɪˈskʌvər" /></label>
      <label>예문 <small>선택</small><textarea {...field('example')} rows={2} maxLength={400} placeholder="영어 예문을 입력하세요" /></label>
      {(draft.example || draft.translation) && <label>예문 해석 <small>선택</small><input {...field('translation')} maxLength={400} placeholder="한국어 해석을 입력하세요" /></label>}
      <button className="btn primary full" disabled={invalid}>{word ? '저장하기' : '추가하기'}</button>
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
        <input hidden type="file" ref={pick} accept="application/json,.json" onChange={e => { void read(e.target.files?.[0]); e.target.value = '' }} />
        {error && <p className="error" role="alert">{error}</p>}
        {sampleCount > 0 && <button type="button" className="delete-samples" onClick={() => setClear(true)}><Trash2 size={15} />예시 단어 삭제 ({sampleCount}개)</button>}
      </section>
      <button className="btn primary full" disabled={!name.trim()}>설정 저장</button>
    </form>
  </Modal>
}
