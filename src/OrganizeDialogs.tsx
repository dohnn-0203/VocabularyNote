import { useState } from 'react'
import { BookIcon, Confirm, Modal } from './ui'
import { colors, newId, normalize, type Book, type Library, type Folder } from './model'
import { bookPath, sections, transferPlan, type Transfer } from './organize'

export function BookOptions({ lib }: { lib: Library }) {
  return <>{sections(lib).map(({ folder, books }) => {
    const options = books.map(b => <option key={b.id} value={b.id}>{b.name}</option>)
    if (!folder) return options
    return !!books.length && <optgroup key={folder.id} label={folder.name}>{options}</optgroup>
  })}</>
}

export function FolderField({ lib, value, change }: { lib: Library, value: string, change: (id: string) => void }) {
  if (!lib.folders?.length) return null
  return <label>폴더<select value={value} onChange={e => change(e.target.value)}>
    <option value="">폴더 밖</option>
    {lib.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
  </select></label>
}

export function EditFolder({ lib, folder, onClose, onSave, onRemove }: {
  lib: Library, folder?: Folder, onClose: () => void, onSave: (folder: Folder, ids: Set<string>) => void,
  onRemove: (id: string) => void,
}) {
  const [name, setName] = useState(folder?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const [selected, setSelected] = useState(() => new Set(lib.books
    .filter(b => folder && b.folderId === folder.id).map(b => b.id)))
  const exists = lib.folders?.some(f => f.id !== folder?.id && normalize(f.name) === normalize(name))
  if (confirm && folder) return <Confirm title="폴더만 삭제할까요?" accept="폴더 삭제"
    message={'‘' + folder.name + '’ 안의 단어장은 폴더 밖으로 옮겨져요. 단어와 학습 기록은 그대로 남아요.'}
    onAccept={() => onRemove(folder.id)} onClose={() => setConfirm(false)} />
  return <Modal title={folder ? '폴더 관리' : '새 폴더'} onClose={onClose} className="compact">
    <form onSubmit={e => {
      e.preventDefault()
      if (name.trim() && !exists) onSave({ id: folder?.id ?? newId(), name: name.trim() }, selected)
    }}>
      <label>폴더 이름<input data-initial-focus="true" placeholder="예) 수능 영어" maxLength={40} required
        value={name} onChange={e => setName(e.target.value)} /></label>
      {exists && <p className="error">이미 사용 중인 폴더 이름이에요.</p>}
      <fieldset><legend>폴더에 담을 단어장</legend>
        <div className="folder-choices">{lib.books.map(b =>
          <label key={b.id} className="checkbox">
            <input type="checkbox" checked={selected.has(b.id)} onChange={() => {
              const ids = new Set(selected)
              if (!ids.delete(b.id)) ids.add(b.id)
              setSelected(ids)
            }} />
            <BookIcon color={b.color} /><span>{bookPath(lib, b)}</span>
          </label>)}</div>
      </fieldset>
      <p className="hint">선택한 단어장은 이 폴더로 이동해요.{folder && ' 이 폴더에서 선택을 해제하면 폴더 밖으로 옮겨져요.'}</p>
      <button className="btn primary full" disabled={!name.trim() || exists}>{folder ? '저장하기' : '만들기'}</button>
      {folder && <button type="button" className="red folder-remove" onClick={() => setConfirm(true)}>폴더 삭제</button>}
    </form>
  </Modal>
}

export function TransferDialog({ lib, ids, mode, onSubmit, onClose }: {
  lib: Library, ids: Set<string>, mode: Transfer, onClose: () => void,
  onSubmit: (target: Book, create: boolean) => void,
}) {
  const [origins] = useState(() => new Map(lib.words.filter(w => ids.has(w.id)).map(w => [w.id, w.bookId])))
  const [target, setTarget] = useState(() => {
    const sources = new Set(origins.values())
    return lib.books.find(b => !sources.has(b.id))?.id ?? ''
  })
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  const exists = !target && lib.books.some(b => normalize(b.name) === normalize(name))
  const book = lib.books.find(b => b.id === target)
  const invalid = target ? !book : exists || !name.trim() || (folder && !lib.folders?.some(f => f.id === folder))
  const { ready, skipped } = transferPlan(lib.words, ids, target)
  const action = mode === 'move' ? '이동' : '복사'
  const changed = ready.length + skipped.length !== ids.size ||
    lib.words.some(w => ids.has(w.id) && origins.get(w.id) !== w.bookId)
  return <Modal title={'단어 ' + action} onClose={onClose} className="compact">
    <form onSubmit={e => {
      e.preventDefault()
      if (!invalid && ready.length && !changed) onSubmit(book ?? {
        id: newId(), name: name.trim(), color: lib.books.length % colors.length, ...(folder && { folderId: folder }),
      }, !book)
    }}>
      <label>{action}할 단어장<select value={target} onChange={e => setTarget(e.target.value)}>
        <BookOptions lib={lib} />
        <option value="">+ 새 단어장 만들기</option>
      </select></label>
      {!target && <>
        <label>새 단어장 이름<input required maxLength={40} placeholder="단어장 이름" value={name} onChange={e => setName(e.target.value)} /></label>
        {exists && <p className="error">이미 사용 중인 이름이에요.</p>}
        <FolderField lib={lib} value={folder} change={setFolder} />
      </>}
      <p className="hint">{mode === 'move' ? '암기 상태와 학습 기록이 함께 이동해요.' : '원본은 유지하고 복사본은 미암기 상태로 시작해요.'}</p>
      {changed && <p className="error">단어 목록이 바뀌었어요. 닫고 다시 선택해 주세요.</p>}
      {!!skipped.length && <p className="hint merge-note" role="status">
        중복 {skipped.length}개 제외 ({skipped.slice(0, 4).map(w => w.term).join(', ')}{skipped.length > 4 && ' 외'})
        <br />같은 철자의 단어는 원래 위치에 남겨요.</p>}
      <button className="btn primary full" disabled={!!invalid || !ready.length || changed}>{ready.length}개 {action}하기</button>
    </form>
  </Modal>
}
