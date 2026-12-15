import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Camera, ChevronDown, ImagePlus, ScanLine } from 'lucide-react'
import type { Data } from '../dictionary/lookup'
import { parts, type Library, type Word } from '../model'
import { Modal } from '../ui'
import { scanPhoto } from './browser'
import { changeTerm, draftFor, review, toWords, type Draft, type Reading } from './entries'
import { maxRows } from './layout'
import './photo.css'

type Props = { active: string, lib: Library, onClose: () => void, onSave: (words: Word[]) => void }
type Result = { readings: Reading[], data?: Data }

export function PhotoImport({ active, lib, onClose, onSave }: Props) {
  const [target, setTarget] = useState(active)
  const bookId = lib.books.find(b => b.id === target)?.id ?? lib.books[0].id
  const [result, setResult] = useState<Result>()
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const [zoom, setZoom] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const job = useRef<AbortController | null>(null)
  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  async function read(event: ChangeEvent<HTMLInputElement>) {
    const image = event.target.files?.[0]
    event.target.value = ''
    if (!image) return
    job.current?.abort()
    const controller = new AbortController()
    job.current = controller
    const { signal } = controller
    const url = URL.createObjectURL(image)
    setPreview(url)
    setZoom(false)
    setError('')
    setResult(undefined)
    setDrafts([])
    setProgress('사진을 열고 있어요.')
    try {
      const next = await scanPhoto(url, signal, message => { if (!signal.aborted) setProgress(message) })
      if (signal.aborted) return
      if (!next.readings.length) {
        setError('단어를 찾지 못했어요. 한쪽 페이지가 화면에 꽉 차도록 밝은 곳에서 다시 찍어 주세요.')
        return
      }
      setResult(next)
      setDrafts(next.readings.map(item => draftFor(item, next.data)))
    } catch {
      if (!signal.aborted) setError('사진을 읽지 못했어요. 연결 상태를 확인하거나 JPG 또는 PNG 파일로 다시 시도해 주세요.')
    } finally {
      if (!signal.aborted) setProgress('')
    }
  }

  const rows = review(drafts, lib.words, bookId)
  const count = rows.filter(row => row.ready).length
  function edit(index: number, patch: Partial<Draft>) {
    setDrafts(prev => prev.map((row, i) => i === index ? { ...row, ...patch } : row))
  }
  return <Modal title="사진으로 추가" onClose={onClose} className={'photo-import' + (result ? ' reviewing' : '')}>
    <input hidden type="file" ref={file} accept="image/*" onChange={read} />
    <input hidden type="file" ref={camera} accept="image/*" capture="environment" onChange={read} />
    {!result ? <>
      <div className="photo-guide">
        {progress ? <><img src={preview} alt="선택한 사진" /><strong role="status">{progress}</strong><progress /></> : <>
          <ScanLine size={38} strokeWidth={1.7} />
          <strong>단어장 한 페이지를 찍어 주세요</strong>
          <p className="hint">영단어와 뜻, 예문이 잘 보이도록<br />책을 펼치고 위에서 반듯하게 찍어 주세요.</p>
        </>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="hint photo-privacy">사진은 이 기기에서만 읽어요. 확인하고 추가한 내용만 단어장에 저장돼요.</p>
      {progress ? <button className="btn full" onClick={onClose}>인식 취소</button> :
        <div className="actions">
          <button className="btn use-camera" onClick={() => camera.current?.click()}><Camera size={18} />사진 촬영</button>
          <button className="btn primary" onClick={() => file.current?.click()}><ImagePlus size={18} />사진 선택</button>
        </div>}
    </> : <form onKeyDown={e => {
      if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
    }} onSubmit={e => {
      e.preventDefault()
      const words = toWords(rows, bookId)
      if (words.length) onSave(words)
    }}>
      <div className="photo-target">
        <button type="button" aria-expanded={zoom} onClick={() => setZoom(!zoom)}>
          <img src={preview} alt="" />{zoom ? '사진 접기' : '사진 보기'}
        </button>
        <label>저장할 단어장<select value={bookId} onChange={e => setTarget(e.target.value)}>
          {lib.books.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}
        </select></label>
      </div>
      {zoom && <img className="photo-preview" src={preview} alt="인식한 원본 사진" />}
      <div>
        <strong>{rows.length}개를 찾았어요</strong>
        <p className="hint">단어를 눌러 수정할 수 있어요. {result.data ? '발음기호는 내장 사전에서 가져왔어요.' : '사전을 불러오지 못해 사진에서 읽은 내용만 표시해요.'}</p>
        {rows.length === maxRows && <p className="hint">한 번에 최대 {maxRows}개까지 읽어요.</p>}
      </div>
      <ul className="photo-rows">{rows.map(({ draft, issue, ready }, i) => {
        const source = result.readings[i]
        const derived = [!source.meaning && draft.meaning && '뜻', !source.example && draft.example && '예문'].filter(Boolean)
        const field = (key: Exclude<keyof Draft, 'selected'>) => ({
          value: draft[key],
          onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => edit(i, { [key]: e.target.value }),
        })
        return <li key={i} className={ready ? 'ready' : ''}>
          <input type="checkbox" aria-label={(draft.term || '단어') + ' 선택'} disabled={!!issue} checked={ready}
            onChange={() => edit(i, { selected: !draft.selected })} />
          <details>
            <summary>
              <span><strong lang="en">{draft.term || '단어 입력'}</strong>{draft.phonetic && <small>[{draft.phonetic}]</small>}
                <span>{draft.meaning}</span>
                {issue ? <em>{issue}</em> : derived.length > 0 && <small>사전에서 {derived.join('과 ')} 보완</small>}
              </span>
              <ChevronDown size={18} />
            </summary>
            <div className="photo-fields">
              <div className="form-pair">
                <label>영단어<input maxLength={100} value={draft.term}
                  onChange={e => edit(i, changeTerm(draft, e.target.value, source, result.data))} /></label>
                <label>품사<select {...field('part')}>{parts.map(p => <option key={p}>{p}</option>)}</select></label>
              </div>
              <label>뜻<input maxLength={250} {...field('meaning')} /></label>
              <label>발음기호<input maxLength={120} {...field('phonetic')} /></label>
              <label>예문<textarea rows={3} maxLength={400} {...field('example')} /></label>
              <label>예문 해석<textarea rows={2} maxLength={400} {...field('translation')} /></label>
            </div>
          </details>
        </li>
      })}</ul>
      <div className="actions">
        <button className="btn" type="button" onClick={() => file.current?.click()}>다른 사진</button>
        <button className="btn primary" type="submit" disabled={!count}>{count}개 추가</button>
      </div>
    </form>}
  </Modal>
}
