import { clean, combine, examplesFor, isEnglish, type Data } from '../dictionary/lookup.ts'
import { newId, normalize, type Word } from '../model.ts'
import { maxRows } from './layout.ts'

export type Reading = { term: string, meaning?: string, example?: string, part?: string }
type Fields = Pick<Word, 'term' | 'part' | 'meaning' | 'phonetic' | 'example' | 'translation'>
export type Draft = Fields & { selected: boolean }

export function definition(text: string) {
  return text.replace(/^[^가-힣~(]+|[^가-힣)]+$/g, '').replace(/\s*[,，.]\s*/g, ', ').trim()
}

// For simple lists without textbook markers, accept one English heading per line.
// A sentence or a whole paragraph must never turn into a list of unrelated words.
export function listReadings(text: string): Reading[] {
  const readings: Reading[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^[\d\s.)\-*☐]+/, '').trim()
    const match = /^([a-z]+(?:['’-][a-z]+)*)(?:\s*\[[^\]]+\])?[\s:=-]*([가-힣~].*)?$/i.exec(line)
    if (match) {
      readings.push({ term: match[1], meaning: definition(match[2] ?? '') })
      if (readings.length === maxRows) break
    } else if (readings.length && /^[A-Z][a-zA-Z'’,;\s-]+[.?!]$/.test(line)) {
      const last = readings[readings.length-1]
      if (!last.example && clean(line).includes(clean(last.term))) last.example = line
    }
  }
  return readings
}

export function draftFor(reading: Reading, data?: Data): Draft {
  const term = clean(reading.term)
  const entry = combine(term, data)
  const first = entry.senses[0]
  const example = reading.example ?? ''
  const pair = !example && data && first ? (first.example ? first : examplesFor(data, term)[0]) : undefined
  return {
    term, selected: true, phonetic: entry.phonetic,
    part: reading.part || first?.part || '기타',
    meaning: reading.meaning || first?.meaning || '',
    example: example || pair?.example || '', translation: pair?.translation || '',
  }
}

// Keep the photographed text and any manual corrections when fixing a headword.
export function changeTerm(draft: Draft, term: string, source: Reading, data?: Data): Draft {
  if (clean(term) === clean(draft.term)) return { ...draft, term }
  const old = draftFor({ term: draft.term }, data)
  const next = draftFor({ term }, data)
  const corrected = { ...draft, term, phonetic: next.phonetic }
  if (!source.part && draft.part === old.part) corrected.part = next.part
  if (!source.meaning && draft.meaning === old.meaning) corrected.meaning = next.meaning
  if (!source.example && draft.example === old.example && draft.translation === old.translation) {
    corrected.example = next.example
    corrected.translation = next.translation
  }
  return corrected
}

function signature(word: Pick<Word, 'term' | 'meaning'>) {
  return JSON.stringify([clean(word.term), normalize(word.meaning).replace(/\s*,\s*/g, ',')])
}

export function review(drafts: Draft[], words: Word[], bookId: string) {
  const seen = new Set(words.filter(word => word.bookId === bookId).map(signature))
  return drafts.map(draft => {
    const key = signature(draft)
    const issue = !isEnglish(clean(draft.term)) ? '영단어 확인' :
      !draft.meaning.trim() ? '뜻 입력 필요' :
      draft.meaning.length > 250 || draft.phonetic.length > 120 || draft.example.length > 400 ||
      draft.translation.length > 400 ? '길이 확인' : seen.has(key) ? '중복' : ''
    if (draft.selected && !issue) seen.add(key)
    return { draft, issue, ready: draft.selected && !issue }
  })
}

export function toWords(rows: ReturnType<typeof review>, bookId: string): Word[] {
  return rows.filter(row => row.ready).map(({ draft }) => ({
    id: newId(), bookId, term: draft.term.trim(), part: draft.part, meaning: draft.meaning.trim(),
    phonetic: draft.phonetic.trim(), example: draft.example.trim(), translation: draft.translation.trim(),
    known: false, wrong: false, starred: false,
  }))
}
