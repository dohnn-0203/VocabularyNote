import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronDown, FolderClosed, FolderOpen, FolderPlus, GripVertical, Pencil, Plus } from 'lucide-react'
import { progressByBook, sections, type Position } from './organize'
import { type Folder, type Library } from './model'
import { BookIcon } from './ui'

export type ShelfActions = {
  lib: Library, group: string, choose: (id: string) => void, createBook: (folderId?: string) => void,
  editFolder: (folder?: Folder) => void, reorder: (id: string, position: Position) => void,
}

type Drag = { id: string, position?: Position, line?: string, after?: boolean }
export function Shelf({ lib, group, choose, createBook, editFolder, reorder }: ShelfActions) {
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [drag, setDrag] = useState<Drag>()
  const [hint, setHint] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const activeFolder = lib.books.find(b => b.id === group)?.folderId
  const stats = progressByBook(lib.words)
  const lists = sections(lib)
  useEffect(() => {
    if (activeFolder) setClosed(old => {
      const next = new Set(old)
      next.delete(activeFolder)
      return next
    })
  }, [activeFolder, group])
  function toggle(id: string) {
    const next = new Set(closed)
    if (!next.delete(id)) next.add(id)
    setClosed(next)
  }
  function point(e: PointerEvent<HTMLButtonElement>, id: string): Drag {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-shelf]')
    if (!hit || !root.current?.contains(hit)) return { id }
    const folderId = hit.dataset.shelf || undefined
    const anchor = hit.dataset.book
    if (!anchor) return { id, line: 'folder:' + (folderId ?? ''), position: { folderId } }
    if (anchor === id) return { id }
    const siblings = lists.find(l => l.folder?.id === folderId)?.books ?? []
    const index = siblings.findIndex(b => b.id === anchor)
    const rect = hit.getBoundingClientRect()
    const offset = (e.clientY - rect.top) / rect.height
    const source = siblings.findIndex(b => b.id === id)
    // Dropping on the middle of a neighboring row should swap the two books.
    const after = source >= 0 && offset >= 0.4 && offset <= 0.6 ? source < index : offset >= 0.5
    return { id, line: anchor, after, position: { folderId, before: siblings[index + Number(after)]?.id } }
  }
  function move(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const scroll = root.current?.closest<HTMLElement>('.drawer') ?? root.current?.closest('aside')
    if (scroll) {
      const box = scroll.getBoundingClientRect()
      if (e.clientY < box.top + 40) scroll.scrollTop -= 14
      else if (e.clientY > box.bottom - 40) scroll.scrollTop += 14
    }
    setDrag(point(e, id))
  }
  function finish(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const { position } = point(e, id)
    setDrag(undefined)
    if (!position) {
      if (e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) setHint(!hint)
      return
    }
    if (position.folderId && closed.has(position.folderId)) toggle(position.folderId)
    reorder(id, position)
  }
  return <div className="book-shelf" ref={root}>
    <div className={'books-header' + (drag?.line === 'folder:' ? ' drop-folder' : '')} data-shelf="">
      <h2>내 단어장</h2>
      <button className="icon" title="새 폴더" aria-label="새 폴더" onClick={() => editFolder()}><FolderPlus size={18} /></button>
      <button className="icon" title="새 단어장" aria-label="새 단어장" onClick={() => createBook()}><Plus size={20} /></button>
    </div>
    {hint && <p className="drag-guide">손잡이를 끌거나 위아래 방향키로 순서를 바꿔요. 폴더 밖으로 옮기려면 ‘내 단어장’ 위에 놓으세요.</p>}
    {lists.map(({ folder, books }) => {
      const open = !folder || !closed.has(folder.id)
      return <div key={folder?.id ?? ''} className={folder ? 'shelf-folder' : ''}>
        {folder && <div className={'folder-title' + (drag?.line === 'folder:' + folder.id ? ' drop-folder' : '')} data-shelf={folder.id}>
          <button aria-expanded={open} className="folder-toggle" onClick={() => toggle(folder.id)} title={folder.name}>
            <ChevronDown size={15} />{open ? <FolderOpen size={18} /> : <FolderClosed size={18} />}
            <span>{folder.name}</span><small>{books.length}</small>
          </button>
          <button className="icon" title="폴더 관리" aria-label={folder.name + ' 폴더 관리'}
            onClick={() => editFolder(folder)}><Pencil size={15} /></button>
          <button className="icon" title="단어장 추가" aria-label={folder.name + '에 새 단어장'}
            onClick={() => createBook(folder.id)}><Plus size={18} /></button>
        </div>}
        {open && <div className="notebooks">
          {folder && !books.length && <button className="folder-empty" data-shelf={folder.id} onClick={() => createBook(folder.id)}>
            <Plus size={14} />단어장 추가</button>}
          {books.map((b, index) => {
            const { total, known } = stats.get(b.id) ?? { total: 0, known: 0 }
            const percent = total ? Math.round(known * 100 / total) : 0
            return <div key={b.id} data-book={b.id} data-shelf={folder?.id ?? ''}
              className={'shelf-entry' + (drag?.id === b.id ? ' moving' : '') +
                (drag?.line === b.id ? drag.after ? ' insert-after' : ' insert-before' : '')}>
              <button className="nav-item book-link" aria-current={group === b.id ? 'page' : undefined} onClick={() => choose(b.id)}>
                <BookIcon color={b.color} />
                <span className="shelf-details"><b title={b.name}>{b.name}</b>
                  <small>{known}/{total}개 <em>{percent}%</em></small>
                  <span className="track"><span style={{ width: percent + '%' }} /></span>
                </span>
              </button>
              {lib.books.length + (lib.folders?.length ?? 0) > 1 && <button type="button" className="icon grip"
                title="끌어서 이동하거나 위아래 방향키로 순서 변경" aria-label={b.name + ' 순서 변경'}
                onPointerDown={e => {
                  if (!e.isPrimary || e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDrag({ id: b.id })
                }}
                onPointerMove={e => move(e, b.id)} onPointerUp={e => finish(e, b.id)}
                onLostPointerCapture={() => setDrag(undefined)}
                onClick={e => { if (e.detail === 0) setHint(!hint) }}
                onKeyDown={e => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                  e.preventDefault()
                  const up = e.key === 'ArrowUp'
                  if (up ? index === 0 : index === books.length - 1) return
                  reorder(b.id, { folderId: folder?.id, before: books[index + (up ? -1 : 2)]?.id })
                }}><GripVertical size={17} /></button>}
            </div>
          })}
        </div>}
      </div>
    })}
  </div>
}
