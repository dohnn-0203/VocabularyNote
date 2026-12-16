import { newId, sensesOf, type Book, type Folder, type Library, type Word } from './model.ts'
import { spelling } from './senses.ts'

export function bookPath(lib: Library, book: Book) {
  const folder = lib.folders?.find(f => f.id === book.folderId)
  return folder ? folder.name + ' / ' + book.name : book.name
}

export function sections(lib: Library) {
  const byFolder = new Map<string, Book[]>()
  for (const b of lib.books) {
    const key = b.folderId ?? ''
    if (!byFolder.has(key)) byFolder.set(key, [])
    byFolder.get(key)!.push(b)
  }
  return [undefined, ...(lib.folders ?? [])].map(folder => ({
    folder, books: byFolder.get(folder?.id ?? '') ?? [],
  }))
}

function inFolder(book: Book, folderId?: string): Book {
  if (book.folderId === folderId) return book
  const { folderId: oldFolder, ...rest } = book
  return folderId ? { ...rest, folderId } : rest
}

// A deleted folder only releases its books. Words and study records keep their IDs.
export function saveFolder(lib: Library, folder: Folder, selected: Set<string>): Library {
  const folders = lib.folders ?? []
  const books = lib.books.map(b => selected.has(b.id) ? inFolder(b, folder.id)
    : b.folderId === folder.id ? inFolder(b) : b)
  return { ...lib, books, folders: folders.some(f => f.id === folder.id)
    ? folders.map(f => f.id === folder.id ? folder : f) : [...folders, folder] }
}

export function removeFolder(lib: Library, id: string): Library {
  if (!lib.folders?.some(f => f.id === id)) return lib
  return { ...lib, folders: lib.folders.filter(f => f.id !== id),
    books: lib.books.map(b => b.folderId === id ? inFolder(b) : b) }
}

export type Position = { folderId?: string, before?: string }

// Use book IDs for anchors so reordering cannot overwrite a newer word or book.
export function moveBook(lib: Library, id: string, { folderId, before }: Position): Library {
  const book = lib.books.find(b => b.id === id)
  if (!book || before === id || (folderId && !lib.folders?.some(f => f.id === folderId))) return lib
  const books = lib.books.filter(b => b.id !== id)
  const index = before ? books.findIndex(b => b.id === before && b.folderId === folderId) : books.length
  if (index < 0) return lib
  books.splice(index, 0, inFolder(book, folderId))
  return { ...lib, books }
}

export function progressByBook(words: Word[]) {
  const counts = new Map<string, { total: number, known: number }>()
  for (const w of words) {
    const stats = counts.get(w.bookId) ?? { total: 0, known: 0 }
    stats.total++
    if (w.known) stats.known++
    counts.set(w.bookId, stats)
  }
  return counts
}

export function matchingBooks(lib: Library, term: string, except?: string) {
  const key = spelling(term)
  if (!key) return []
  const ids = new Set(lib.words.filter(w => w.id !== except && spelling(w.term) === key).map(w => w.bookId))
  return lib.books.filter(b => ids.has(b.id))
}

export function byPart(words: Word[], part: string) {
  return part ? words.filter(w => sensesOf(w).some(s => s.part === part)) : words
}

// Keep conflicting words in the source, including repeated terms across selected books.
export function transferPlan(words: Word[], ids: Set<string>, target: string) {
  const used = new Set(words.filter(w => w.bookId === target).map(w => spelling(w.term)))
  const ready: Word[] = [], skipped: Word[] = []
  for (const w of words) {
    if (!ids.has(w.id)) continue
    const term = spelling(w.term)
    if (used.has(term)) skipped.push(w)
    else { ready.push(w); used.add(term) }
  }
  return { ready, skipped }
}

export type Transfer = 'move' | 'copy'
export function transferWords(lib: Library, ids: Set<string>, target: string, mode: Transfer) {
  if (!lib.books.some(b => b.id === target)) return lib
  const { ready } = transferPlan(lib.words, ids, target)
  if (!ready.length) return lib
  if (mode === 'copy') {
    const copies = ready.map(w => ({ ...w, id: newId(), bookId: target, known: false, wrong: false,
      starred: false, sample: false, ...(w.senses && { senses: w.senses.map(s => ({ ...s })) }) }))
    return { ...lib, words: [...copies, ...lib.words] }
  }
  const moving = new Set(ready.map(w => w.id))
  return { ...lib, words: lib.words.map(w => moving.has(w.id) ? { ...w, bookId: target } : w) }
}
