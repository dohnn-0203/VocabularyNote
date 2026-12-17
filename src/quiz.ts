import { curated } from './dictionary/curated.ts'
import { inGroup, normalize, shuffle, splitMeanings, type Library, type QuizAnswers, type Word } from './model.ts'

export type QuizMode = { format: 'typing' | 'choice', target: keyof QuizAnswers, order?: 'random' | 'oldest' }
export type Question = { word: Word, choices: string[], accepted: Set<string>, target: QuizMode['target'] }
type Pair = Pick<Word, 'term' | 'meaning' | 'senses' | 'originalMeaning' | 'quizAnswers'>

export function quizRange(pool: Word[], scope: string, books: Set<string>, current: Word[] | undefined, unknown: boolean) {
  const visible = scope === 'current' ? new Set(current?.map(w => w.id)) : undefined
  return pool.filter(w => (!unknown || !w.known) && (visible ? visible.has(w.id)
    : scope === 'books' ? books.has(w.bookId) : inGroup(w, scope)))
}

export function quizCount(size: string, custom: string, available: number) {
  if (size === 'all') return available
  if (size !== 'custom') return Math.min(Number(size), available)
  const count = Number(custom)
  return /^\d+$/.test(custom) && count >= 1 && count <= available ? count : 0
}

const extras: Pair[] = Array.from(curated, ([term, entry]) => ({ term, meaning: entry.senses[0].meaning, senses: entry.senses }))

function key(text: string) {
  return normalize(text.normalize('NFC').replace(/[’‘]/g, "'")).replace(/\s*([,;/'-])\s*/g, '$1')
}

function meaningKey(text: string) {
  const value = key(text)
  return /[가-힣]/.test(value) ? value.replace(/[\s~～]/g, '') : value
}

// Keep the complete definition and also accept one of its listed senses.
function variants(word: Pair, target: QuizMode['target']) {
  const added = word.quizAnswers?.[target] ?? []
  if (target === 'term') return [word.term, ...added].map(key)
  const definitions = [word.meaning, word.originalMeaning ?? '', ...(word.senses ?? []).map(s => s.meaning), ...added]
  return definitions.flatMap(s => [s, ...splitMeanings(s)]).map(meaningKey).filter(Boolean)
}

export function answerError(values: string[], target: keyof QuizAnswers) {
  const seen = new Set<string>()
  for (const text of values) {
    const value = target === 'term' ? key(text) : meaningKey(text)
    if (!value || !splitMeanings(value).length) return '빈칸에 정답을 입력하거나 해당 칸을 삭제해 주세요.'
    if (seen.has(value)) return '같은 정답은 한 번만 입력해 주세요.'
    seen.add(value)
  }
  return ''
}

export function withAnswers(word: Word, target: keyof QuizAnswers, values: string[]) {
  const quizAnswers = { ...word.quizAnswers }
  if (values.length) quizAnswers[target] = values.map(v => v.trim())
  else delete quizAnswers[target]
  return { ...word, quizAnswers: quizAnswers.term || quizAnswers.meaning ? quizAnswers : undefined }
}

// Editing the current answer changes one grade, never the number of attempts.
export function reviseGrade(lib: Library, word: Word, date: string, before: boolean, after: boolean): Library {
  const day = lib.days[date]
  const correct = day?.correct + (after ? 1 : -1)
  const changed = before !== after && day?.studied.includes(word.id) && correct >= 0 && correct <= day.answers
  return {
    ...lib,
    words: lib.words.map(w => w.id !== word.id ? w : {
      ...w, quizAnswers: word.quizAnswers, sample: false, ...(changed && { known: after, wrong: !after }),
    }),
    days: changed ? { ...lib.days, [date]: { ...day, correct } } : lib.days,
  }
}

export function isCorrect(question: Question, input: string) {
  if (question.target === 'term') return !!key(input) && question.accepted.has(key(input))
  if (question.accepted.has(meaningKey(input))) return true
  const answers = splitMeanings(input)
  return answers.length > 0 && answers.every(x => question.accepted.has(meaningKey(x)))
}

export function questionsFor(words: Word[], pool: Word[], limit: number, mode: QuizMode): Question[] {
  const { target, format } = mode
  const prompt = target === 'term' ? 'meaning' : 'term'
  const solutions = new Map<string, Set<string>>()
  // The same word may have been saved several times with different meanings, or vice versa.
  for (const word of pool) {
    const clue = target === 'term' ? meaningKey(word.meaning) : key(word.term)
    const valid = solutions.get(clue) ?? new Set<string>()
    for (const value of variants(word, target)) valid.add(value)
    solutions.set(clue, valid)
  }
  const candidates = format === 'choice' ? shuffle(pool) : []
  // A second copy or dictionary entry can make an otherwise unrelated option ambiguous.
  const termsByMeaning = new Map<string, Set<string>>()
  if (format === 'choice' && target === 'term') {
    for (const candidate of [...pool, ...extras]) {
      for (const meaning of variants(candidate, 'meaning')) {
        const terms = termsByMeaning.get(meaning) ?? new Set<string>()
        terms.add(key(candidate.term))
        termsByMeaning.set(meaning, terms)
      }
    }
  }
  // The library is newest first, even when the visible list is sorted or filtered.
  const ids = new Set(words.map(w => w.id))
  const eligible = pool.filter(w => ids.has(w.id))
  const ordered = mode.order === 'oldest' ? eligible.reverse() : shuffle(eligible)
  return ordered.slice(0, limit).map(word => {
    const clue = target === 'term' ? meaningKey(word.meaning) : key(word.term)
    const accepted = solutions.get(clue) ?? new Set(variants(word, target))
    if (format === 'typing') return { word, accepted, target, choices: [] }

    const choices = [word[target]]
    const blocked = new Set(accepted)
    if (target === 'term') {
      for (const sense of variants(word, 'meaning')) {
        for (const term of termsByMeaning.get(sense) ?? []) blocked.add(term)
      }
    }
    function addOptions(list: Pair[]) {
      const start = Math.floor(Math.random() * list.length)
      for (let i = 0; i < list.length && choices.length < 4; i++) {
        const other = list[(start + i) % list.length]
        if (key(other[prompt]) === key(word[prompt])) continue
        const values = variants(other, target)
        if (values.some(v => blocked.has(v))) continue
        choices.push(other[target])
        for (const value of values) blocked.add(value)
      }
    }
    addOptions(candidates)
    // Only the wrong options may come from the bundled dictionary in a small notebook.
    if (choices.length < 4) addOptions(shuffle(extras))
    return { word, accepted, target, choices: shuffle(choices) }
  })
}
