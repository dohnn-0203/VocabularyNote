import { useEffect, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { sensesOf, type Library } from '../model'
import { enrichWord, parseSupplement, spelling, type Vocabulary } from '../senses'
import { Modal } from '../ui'
import { Details } from '../WordList'
import { lookupFor, loadData, type Data } from './lookup'

type Props = { lib: Library, onSave: (lib: Library) => void, onClose: () => void }

export function Enrich({ lib, onSave, onClose }: Props) {
  const [data, setData] = useState<Data>()
  const [file, setFile] = useState<Map<string, Vocabulary>>()
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<string[]>(() => lib.books.map(b => b.id))
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let active = true
    void loadData().then(d => { if (active) setData(d) }, () => {
      if (active) setError('기기 사전을 불러오지 못했어요.')
    })
    return () => { active = false }
  }, [])
  async function read(source?: File) {
    if (!source) return
    setError('')
    setReading(true)
    setFile(undefined)
    try {
      if (source.size > 2_000_000) throw Error()
      setFile(parseSupplement(await source.text()))
    } catch {
      setError('2MB 이하의 올바른 사전 파일을 선택해 주세요.')
    } finally { setReading(false) }
  }
  const words = lib.words.map(word => {
    if (!selected.includes(word.bookId) || (!data && !file)) return word
    const key = spelling(word.term)
    const entry = file ? file.get(key) : lookupFor(key, [word], data)
    return entry ? enrichWord(word, entry, !!file) : word
  })
  const changes = words.filter((word, i) => word !== lib.words[i])
  const next = { ...lib, words }
  const tooLarge = new Blob([JSON.stringify(next)]).size > 5_000_000
  return <Modal title="사전 정보 채우기" onClose={onClose} className="word-editor">
    <form onSubmit={event => {
      event.preventDefault()
      if (!reading && changes.length && !error && !tooLarge) onSave(next)
    }}>
      <p className="hint">선택한 단어장의 기존 뜻과 학습 기록을 유지하고, 일치하는 단어에 사전 정보를 더해요. 검색어는 외부에 보내지 않아요.</p>
      <div className="enrich-books">{lib.books.map(book => <label key={book.id} className="checkbox">
        <input type="checkbox" checked={selected.includes(book.id)} onChange={e => setSelected(e.target.checked ?
          [...selected, book.id] : selected.filter(id => id !== book.id))} />{book.name}
      </label>)}</div>
      <details className="enrich-source">
        <summary>{file ? '선택한 사전 파일 사용 중' : '기기 사전 사용 중'}</summary>
        <p className="hint">개인 사전 파일을 선택하면 파일과 일치하는 단어만 보완해요. 영단어, 발음 기호, 품사, 뜻, 예문, 해석 순으로 탭으로 구분한 TSV 파일을 사용하세요.</p>
        <button type="button" className="btn" disabled={reading} onClick={() => input.current?.click()}><FileUp size={16} />사전 파일 선택</button>
        <input hidden type="file" ref={input} accept=".tsv,text/tab-separated-values"
          onChange={e => { void read(e.target.files?.[0]); e.target.value = '' }} />
        {(file || error) && <button type="button" className="text-link" onClick={() => { setFile(undefined); setError('') }}>기기 사전으로 전환</button>}
      </details>
      {file && <p className="hint">품사가 기타이고 예문이 없는 기존 단어는 파일의 뜻으로 정리해요. 원래 뜻은 단어 수정 화면에 별도로 보관하고 퀴즈 정답으로 인정해요.</p>}
      {error || tooLarge ? <p role="alert" className="error">{error || '저장 용량을 초과해요. 단어장을 더 적게 선택해 주세요.'}</p> :
        <p role="status" className="enrich-status">{reading || (!data && !file) ? '사전을 준비하고 있어요…' :
          changes.length ? '변경할 단어 ' + changes.length + '개' : '새로 채울 정보가 없어요.'}</p>}
      {!!changes.length && !reading && !error && <div className="enrich-preview">
        {changes.map(word => <details key={word.id}>
          <summary>{word.term} <small>{sensesOf(word).length}개 뜻</small></summary>
          <Details word={word} />
        </details>)}
      </div>}
      <div className="save-senses"><button type="submit" className="btn primary full" disabled={!changes.length || reading || !!error || tooLarge}>
        {changes.length}개 단어에 적용
      </button></div>
    </form>
  </Modal>
}
