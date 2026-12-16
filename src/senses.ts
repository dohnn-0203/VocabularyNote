import { allMeanings, newId, normalize, parts, sensesOf, splitMeanings, type Sense, type Word } from './model.ts'

export type Vocabulary = { phonetic: string, senses: Sense[] }
export const spelling = (value: string) => normalize(value).replaceAll('’', "'")
const terms = (value: string) => splitMeanings(value).map(normalize)

export function includesSense(rows: Sense[], sense: Sense) {
  const existing = new Set(rows.filter(row => row.part === sense.part).flatMap(row => terms(row.meaning)))
  return terms(sense.meaning).every(value => existing.has(value))
}

// Prefer an existing example. Only attach a translation if it belongs to that example.
export function mergeSenses(current: Sense[], incoming: Sense[]) {
  const rows = current.map(row => ({ ...row }))
  for (const sense of incoming) {
    const { part, meaning, example, translation } = sense
    if (!splitMeanings(meaning).length) {
      if (example || translation) rows.push({ part, meaning, example, translation })
      continue
    }
    const matched = rows.find(row => row.part === part && normalize(row.meaning) === normalize(meaning) &&
      (!example || (!row.example && !row.translation) || normalize(row.example) === normalize(example)) &&
      (!translation || !row.translation || normalize(row.translation) === normalize(translation)))
    if (matched) {
      if (example && !matched.example && !matched.translation) Object.assign(matched, { example, translation })
      if (normalize(matched.example) === normalize(example) && !matched.translation) matched.translation = translation
    } else if (!example && !translation && part === '기타' &&
      terms(meaning).every(value => rows.some(row => terms(row.meaning).includes(value)))) {
      continue
    } else if (example || translation || !includesSense(rows, sense)) {
      rows.push({ part, meaning, example, translation })
    }
  }
  return rows
}

// Keep v1 readers and backups working. Long definitions remain complete in senses.
export function withSenses(word: Word, senses: Sense[]): Word {
  const combined = allMeanings(senses)
  const meaning = senses.length > 1 && combined && combined.length <= 250 ? combined : senses[0].meaning
  const { part, example, translation } = senses[0]
  return { ...word, part, example, translation, meaning, senses }
}

// A flat legacy definition can mix several parts. Redistribute only exact matches.
// Never discard an original example, unmatched gloss, ID or learning state.
export function enrichWord(word: Word, entry: Vocabulary, completeEntry = false): Word {
  if (!entry.senses.some(s => splitMeanings(s.meaning).length)) return word
  const rows = sensesOf(word)
  let next: Sense[]
  if (completeEntry && !word.senses && word.part === '기타' && !word.example && !word.translation) {
    // For a reviewed replacement, keep even spelling and spacing variants verbatim.
    return withSenses({ ...word, originalMeaning: word.meaning, phonetic: word.phonetic || entry.phonetic },
      mergeSenses([], entry.senses))
  }
  if (!word.senses && word.part === '기타' && !word.example && !word.translation) {
    const supplied = new Set(entry.senses.flatMap(s => terms(s.meaning)))
    const rest = splitMeanings(word.meaning).filter(x => !supplied.has(normalize(x)))
    next = mergeSenses([], entry.senses)
    if (rest.length || !splitMeanings(word.meaning).length) {
      const left = rest.join(', ')
      const meaning = left && left.length <= 250 ? left : word.meaning
      next = mergeSenses(next, [{ ...rows[0], meaning }])
    }
  } else {
    next = mergeSenses(rows, entry.senses)
  }
  const phonetic = word.phonetic || entry.phonetic
  if (phonetic === word.phonetic && JSON.stringify(next) === JSON.stringify(rows)) return word
  return withSenses({ ...word, phonetic }, next)
}

// The dictionary saves the entire entry, independent of the visible page or part filter.
export function collectWord(words: Word[], bookId: string, term: string, entry: Vocabulary, starred = false): Word {
  const same = words.find(w => w.bookId === bookId && spelling(w.term) === spelling(term))
  if (!same) {
    const senses = mergeSenses([], entry.senses)
    return withSenses({ ...senses[0], term, bookId, phonetic: entry.phonetic, id: newId(),
      known: false, wrong: false, starred }, senses)
  }
  const previous = same.senses
  if (!previous) return enrichWord(same, entry)

  // v0.7.0 could save synonyms separately with the same example. Rejoin those rows.
  const rows = previous.map(row => {
    const full = entry.senses.find(s => s.part === row.part && s.example === row.example &&
      s.translation === row.translation && includesSense([s], row) && !includesSense([row], s))
    return full ? { ...row, meaning: full.meaning } : row
  })
  const expanded = rows.some((row, i) => row !== previous[i])
  return enrichWord(expanded ? withSenses(same, mergeSenses([], rows)) : same, entry)
}

// Optional locally selected supplement. It cannot create books or change any progress fields.
export function parseSupplement(text: string) {
  const result = new Map<string, Vocabulary>()
  for (const line of text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/)) {
    if (!line.trim()) continue
    const [name, phonetic, part, meaning, example = '', translation = '', extra] = line.split('\t').map(x => x.trim())
    if (!name || name.length > 100 || !meaning || meaning.length > 250 || !splitMeanings(meaning).length ||
      !parts.includes(part) || phonetic.length > 120 || example.length > 400 || translation.length > 400 ||
      extra !== undefined) throw Error('invalid row')
    const key = spelling(name)
    const entry = result.get(key) ?? { phonetic, senses: [] as Sense[] }
    entry.senses.push({ part, meaning, example, translation })
    result.set(key, entry)
  }
  if (!result.size) throw Error('empty supplement')
  return result
}
