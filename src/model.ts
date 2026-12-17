export const colors = ['#8572F5', '#599EF9', '#31C49C', '#FFA64B', '#F482A8', '#6F80A4'] as const
export const parts = ['명사', '동사', '형용사', '부사', '전치사', '접속사', '대명사', '표현', '기타']
export const groups: Record<string, string> = { all: '전체 단어', stars: '즐겨찾기', wrong: '오답 노트' }
export const sortNames = ['최신순', '오래된순', '알파벳순', '무작위순'] as const
export type Sort = typeof sortNames[number]
export type Filter = '전체' | '미암기' | '암기 완료'
export type Folder = { id: string, name: string }
export type Book = { id: string, name: string, color: number, sample?: boolean, folderId?: string }
export type Sense = { part: string, meaning: string, example: string, translation: string }
export type QuizAnswers = { term?: string[], meaning?: string[] }
export type Word = Sense & {
  quizAnswers?: QuizAnswers,
  id: string, bookId: string, term: string, phonetic: string, senses?: Sense[], originalMeaning?: string,
  known: boolean, starred: boolean, wrong: boolean, sample?: boolean,
}
export type Day = { studied: string[], correct: number, answers: number }
export type Library = {
  version: 1, books: Book[], folders?: Folder[], words: Word[], days: Record<string, Day>,
  goal: number, name: string, speed: number,
}
export const key = 'vocanote.library.v1'

function ensureBook(books: Book[]): Book[] {
  return books.length ? books : [{ id: newId(), name: '내 단어장', color: 0 }]
}

export function emptyLibrary(): Library {
  return { version: 1, books: ensureBook([]), words: [], days: {}, goal: 20, name: '학습자', speed: 1 }
}

export function removeBook(lib: Library, id: string): Library {
  const books = lib.books.filter(book => book.id !== id)
  if (books.length === lib.books.length) return lib
  return { ...lib, books: ensureBook(books), words: lib.words.filter(word => word.bookId !== id) }
}

export function removeSamples(lib: Library): Library {
  const words = lib.words.filter(w => w.sample !== true)
  const books = lib.books.filter(b => b.sample !== true || words.some(w => w.bookId === b.id))
  return { ...lib, words, books: ensureBook(books) }
}

export function newId() {
  return globalThis.crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)
}
export function localDate(when = new Date()) {
  const month = String(when.getMonth() + 1).padStart(2, '0')
  const day = String(when.getDate()).padStart(2, '0')
  return when.getFullYear() + '-' + month + '-' + day
}
export function inGroup(word: Word, group: string) {
  switch (group) {
    case 'all': return true
    case 'stars': return word.starred
    case 'wrong': return word.wrong
    default: return word.bookId === group
  }
}
export function normalize(text: string) {
  return text.toLocaleLowerCase().trim().replace(/\s+/g, ' ')
}

// A v1 record may have only the original four flat fields.
export function sensesOf(word: Sense & { senses?: Sense[] }): Sense[] {
  const { part, meaning, example, translation } = word
  return word.senses ?? [{ part, meaning, example, translation }]
}

export function splitMeanings(value: string) {
  return value.split(/[,;/，、；\n]+(?![^()]*\))/).map(x => x.trim()).filter(Boolean)
}

export function allMeanings(senses: Sense[]) {
  return [...new Set(senses.flatMap(s => splitMeanings(s.meaning)))].join(', ')
}

export function selectWords(words: Word[], group: string, search: string) {
  const query = normalize(search)
  return query ? words.filter(w => [w.term, w.originalMeaning ?? '', ...sensesOf(w).map(s => s.meaning)].some(s => normalize(s).includes(query)))
    : words.filter(w => inGroup(w, group))
}

export function filterWords(words: Word[], filter: Filter, sort: Sort, order: string[]) {
  const view = words.filter(w => filter === '전체' || w.known === (filter === '암기 완료'))
  if (sort === '오래된순') return view.reverse()
  if (sort === '알파벳순') return view.sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }))
  if (sort === '무작위순') {
    const ranks = new Map(order.map((id, i) => [id, i]))
    view.sort((a, b) => (ranks.get(a.id) ?? -1) - (ranks.get(b.id) ?? -1))
  }
  return view
}

export function shuffle<T>(items: T[]) {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

export function record(lib: Library, id: string, success: boolean, mode: 'quiz' | 'cards' | 'check', date = localDate()): Library {
  const day = lib.days[date] ?? { studied: [], correct: 0, answers: 0 }
  const studied = day.studied.includes(id) ? day.studied : [...day.studied, id]
  const quiz = mode === 'quiz'
  return {
    ...lib,
    days: { ...lib.days, [date]: {
      studied, correct: day.correct + Number(quiz && success), answers: day.answers + Number(quiz),
    } },
    words: mode === 'cards' ? lib.words : lib.words.map(w => w.id !== id ? w : {
      ...w, known: success, wrong: quiz ? !success : w.wrong,
    }),
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max
const required = (v: unknown, max: number) => str(v, max) && !!(v as string).trim()
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0

// A backup replaces the complete library. Validate references and every rendered field first.
export function parseLibrary(json: string): Library {
  const v: unknown = JSON.parse(json)
  const invalid = new Error('올바른 VocaNote 백업 파일을 선택해 주세요.')
  if (!isObject(v) || v.version !== 1 || !Array.isArray(v.books) || !v.books.length ||
    !Array.isArray(v.words) || !isObject(v.days) || !count(v.goal) || !v.goal || v.goal > 999 ||
    !required(v.name, 20) || ![0.75, 1, 1.25].includes(Number(v.speed)) || typeof v.speed !== 'number') throw invalid
  const folders = new Set<string>()
  if (v.folders !== undefined) {
    if (!Array.isArray(v.folders)) throw invalid
    for (const f of v.folders) {
      if (!isObject(f) || typeof f.id !== 'string' || !required(f.id, 100) || folders.has(f.id) ||
        !required(f.name, 40) || f.folderId !== undefined) throw invalid
      folders.add(f.id)
    }
  }
  const books = new Set<string>(), words = new Set<string>()
  for (const b of v.books) {
    if (!isObject(b) || typeof b.id !== 'string' || !required(b.id, 100) || books.has(b.id) ||
      b.id in groups || !required(b.name, 40) || !count(b.color) || b.color >= colors.length ||
      (b.folderId !== undefined && (typeof b.folderId !== 'string' || !folders.has(b.folderId)))) throw invalid
    if (b.sample === undefined && b.id.startsWith('book-')) b.sample = true
    books.add(b.id)
  }
  for (const w of v.words) {
    if (!isObject(w) || typeof w.id !== 'string' || !required(w.id, 100) || words.has(w.id) ||
      typeof w.bookId !== 'string' || !books.has(w.bookId) || !required(w.term, 100) || !required(w.meaning, 250) ||
      !str(w.phonetic, 120) || !str(w.example, 400) || !str(w.translation, 400) ||
      typeof w.part !== 'string' || !parts.includes(w.part) ||
      ![w.starred, w.wrong, w.known].every(x => typeof x === 'boolean')) throw invalid
    if (w.originalMeaning !== undefined && !str(w.originalMeaning, 250)) throw invalid
    if (w.quizAnswers !== undefined) {
      if (!isObject(w.quizAnswers)) throw invalid
      for (const [target, entries] of Object.entries(w.quizAnswers)) {
        if ((target !== 'term' && target !== 'meaning') || !Array.isArray(entries) ||
          !entries.every(value => required(value, target === 'term' ? 100 : 250))) throw invalid
      }
    }
    if (w.senses !== undefined && (!Array.isArray(w.senses) || !w.senses.length ||
      !w.senses.every(s => isObject(s) && typeof s.part === 'string' && parts.includes(s.part) &&
        required(s.meaning, 250) && str(s.example, 400) && str(s.translation, 400)))) throw invalid
    if (w.sample === undefined && w.id.startsWith('example-')) w.sample = true
    words.add(w.id)
  }
  for (const [date, d] of Object.entries(v.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isObject(d) || !Array.isArray(d.studied) ||
      !d.studied.every(id => required(id, 100)) || !count(d.correct) || !count(d.answers) || d.correct > d.answers) throw invalid
  }
  return v as Library
}
