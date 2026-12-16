import { curated } from './dictionary/curated.ts'
import { normalize, shuffle, splitMeanings, type Word } from './model.ts'

export type QuizMode = { format: 'typing' | 'choice', target: 'term' | 'meaning' }
export type Question = { word: Word, choices: string[], accepted: Set<string>, target: QuizMode['target'] }
type Pair = Pick<Word, 'term' | 'meaning' | 'senses' | 'originalMeaning'>

const extras: Pair[] = Array.from(curated, ([term, entry]) => ({ term, meaning: entry.senses[0].meaning }))

function key(text: string) {
  return normalize(text.normalize('NFC').replace(/[’‘]/g, "'")).replace(/\s*([,;/])\s*/g, '$1')
}

function meaningKey(text: string) {
  const value = key(text)
  return /[가-힣]/.test(value) ? value.replace(/[\s~～]/g, '') : value
}

// Keep the complete definition and also accept one of its listed senses.
function variants(word: Pair, target: QuizMode['target']) {
  const full = key(word[target])
  if (target === 'term') return [full]
  const definitions = [word.meaning, word.originalMeaning ?? '', ...(word.senses ?? []).map(s => s.meaning)]
  return definitions.flatMap(s => [s, ...splitMeanings(s)]).map(meaningKey).filter(Boolean)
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
  return shuffle(words).slice(0, limit).map(word => {
    const clue = target === 'term' ? meaningKey(word.meaning) : key(word.term)
    const accepted = solutions.get(clue) ?? new Set(variants(word, target))
    if (format === 'typing') return { word, accepted, target, choices: [] }

    const choices = [word[target]]
    const blocked = new Set(accepted)
    const senses = new Set(variants(word, 'meaning'))
    function addOptions(list: Pair[]) {
      const start = Math.floor(Math.random() * list.length)
      for (let i = 0; i < list.length && choices.length < 4; i++) {
        const other = list[(start + i) % list.length]
        if (key(other[prompt]) === key(word[prompt])) continue
        if (target === 'term' && variants(other, 'meaning').some(s => senses.has(s))) continue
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
