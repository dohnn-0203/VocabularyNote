import { curated, type Entry, type Sense } from './curated.ts'
import { spelling, includesSense, mergeSenses } from '../senses.ts'
import { sensesOf, splitMeanings, type Word } from '../model.ts'
import { decodeSense, extendIndex, readPack, type Detail } from './lexicon.ts'

export const clean = spelling
export const isEnglish = (q: string) => q.length <= 100 && /^[a-z]+(?:[ '-][a-z]+)*$/.test(q)
export const isKorean = (q: string) => /^[가-힣]+(?: [가-힣]+)*$/.test(q)
const parts = new Map(Object.entries({
  noun: '명사', verb: '동사', adjective: '형용사', adverb: '부사', pronoun: '대명사',
  preposition: '전치사', conjunction: '접속사', phrase: '표현', interjection: '표현', idiom: '표현',
}))
const partName = (name: string) => parts.get(name) ?? '기타'
export type Pair = { example: string, translation: string, enId: string, enAuthor: string, koId: string, koAuthor: string }
export function parseData(text: string, supplement = '') {
  const [entries, pairs] = text.replaceAll('\r', '').trim().split('\n\n')
  if (!pairs) throw Error('Missing sentence pairs')
  const index = new Map<string, string[]>()
  for (const [word, entry] of curated) index.set(word, [entry.senses.map(x => x.meaning).join(', ')])
  for (const row of entries.split('\n')) {
    const [term, meaning, phonetic = '', part = ''] = row.split('\t')
    if (!index.has(term)) index.set(term, [meaning, phonetic, partName(part)])
  }
  const sentences: Pair[] = pairs.split('\n').map(row => {
    const [example, translation, enId, enAuthor, koId, koAuthor] = row.split('\t')
    return { example, translation, enId, enAuthor, koId, koAuthor }
  })
  if (supplement) extendIndex(index, supplement.replaceAll('\r', ''), curated)
  return { index, sentences, pairsById: new Map(sentences.map(pair => [pair.enId, pair])),
    pairsByExample: new Map(sentences.map(pair => [pair.example, pair])), expanded: !!supplement }
}
export type Data = ReturnType<typeof parseData>
let data: Promise<Data> | undefined
async function readData() {
  const [base, supplement] = await Promise.all([readPack('dictionary'), readPack('ko').catch(() => '')])
  return parseData(base, supplement)
}
export function loadData() {
  return data ??= readData().catch(error => { data = undefined; throw error })
}

export function findMatches(data: Data, query: string, limit: number) {
  const matches: string[] = [], more: string[] = []
  const korean = isKorean(query)
  if (!query || (!korean && !/^[a-z '-]+$/.test(query))) return []
  for (const [word, [meaning]] of data.index) {
    if (korean) {
      if (!meaning.includes(query)) continue
      if (meaning.split(/,\s*/).includes(query)) matches.push(word)
      else if (more.length < limit) more.push(word)
    } else if (word.startsWith(query)) {
      if (word === query) matches.unshift(word)
      else matches.push(word)
    }
    if (matches.length >= limit) break
  }
  if (!korean && data.index.has(query) && !matches.includes(query)) matches.unshift(query)
  return [...matches, ...more].slice(0, limit)
}

// Keep the matching gloss visible even when a phone truncates long previews.
export function previewMeaning(data: Data, word: string, query: string) {
  const meaning = data.index.get(word)?.[0] ?? ''
  if (!isKorean(query)) return meaning
  const glosses = meaning.split(/,\s*/)
  const match = glosses.find(g => g === query) ?? glosses.find(g => g.includes(query))
  return match ? [match, ...glosses.filter(g => g !== match)].join(', ') : meaning
}

export function examplesFor(data: Data, word: string) {
  if (!isEnglish(word)) return []
  const pattern = new RegExp('(?:^|[^a-z])' + word + '(?:$|[^a-z])', 'i')
  const matches: Pair[] = []
  for (const pair of data.sentences) {
    if (pattern.test(pair.example)) matches.push(pair)
    if (matches.length === 3) break
  }
  return matches
}

function text(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length <= max ? value.trim() : ''
}
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : [] }
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}
export type Extra = Entry & { english: Sense[], parts: string[] }

// Walk subsenses too. Translations of common words often only occur on child senses.
export function parseResponse(value: unknown, word: string): Extra {
  const result: Extra = { senses: [], english: [], synonyms: [], antonyms: [], phonetic: '', parts: [] }
  const seen = new Map<string, Sense>()
  function related(target: string[], values: unknown) {
    for (const item of array(values)) {
      const term = clean(text(item, 70))
      if (isEnglish(term) && term !== word && !target.includes(term)) target.push(term)
    }
  }
  function readSense(value: unknown, part: string, depth: number) {
    const sense = object(value)
    related(result.synonyms, sense.synonyms)
    related(result.antonyms, sense.antonyms)
    const example = array(sense.examples).map(v => text(v, 400)).find(Boolean) ?? ''
    const definition = text(sense.definition, 250)
    if (definition) result.english.push({ part, meaning: definition, example, translation: '' })
    for (const item of array(sense.translations)) {
      const translation = object(item)
      const meaning = text(translation.word, 250)
      if (object(translation.language).code !== 'ko' || !/[가-힣]/.test(meaning)) continue
      const id = part + '\t' + meaning
      const existing = seen.get(id)
      if (existing) {
        if (!existing.example) existing.example = example
        continue
      }
      const row = { part, meaning, example, translation: '' }
      result.senses.push(row)
      seen.set(id, row)
    }
    if (depth < 6) for (const sub of array(sense.subsenses)) readSense(sub, part, depth + 1)
  }
  for (const row of array(object(value).entries)) {
    const item = object(row)
    const part = partName(text(item.partOfSpeech, 24))
    if (!result.parts.includes(part)) result.parts.push(part)
    for (const pronunciation of array(item.pronunciations)) {
      const p = object(pronunciation)
      if (!result.phonetic && p.type === 'ipa') result.phonetic = text(p.text, 120).replace(/^\/|\/$|^\[|\]$/g, '')
    }
    related(result.synonyms, item.synonyms)
    related(result.antonyms, item.antonyms)
    for (const sense of array(item.senses)) readSense(sense, part, 0)
  }
  return result
}

// A gloss can recur in overlapping synonym groups. Offer it once per part.
function additionalSenses(existing: Sense[], incoming: Sense[]) {
  const key = (part: string, gloss: string) => part + '\t' + clean(gloss)
  const seen = new Set(existing.flatMap(row => splitMeanings(row.meaning).map(g => key(row.part, g))))
  return incoming.flatMap(row => {
    const glosses = splitMeanings(row.meaning)
    const fresh = glosses.filter(gloss => {
      const id = key(row.part, gloss)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    if (!fresh.length) return []
    if (fresh.length === glosses.length) return [row]
    // A removed gloss may have been the only one illustrated by the sentence.
    // Keep the example only if its translation supports a remaining gloss.
    const supported = fresh.some(gloss => row.translation.includes(gloss))
    return [{ ...row, meaning: fresh.join(', '), ...(supported ? {} : { example: '', translation: '' }) }]
  })
}

export function combine(term: string, data?: Data, extra?: Extra): Entry {
  const local = curated.get(term)
  const [meaning, ipa, part, ...packed] = data?.index.get(term) ?? []
  const senses = (local?.senses ?? []).map(s => ({ ...s }))
  if (packed.length) {
    senses.push(...additionalSenses(senses, packed.map(row => decodeSense(row, data?.pairsById))))
  } else if (!local && meaning) {
    const online = extra?.senses.find(s => s.meaning === meaning && (part === '기타' || s.part === part))
    const inferred = extra?.parts.length === 1 ? extra.parts[0] : '기타'
    senses.push(online ? { ...online } : { meaning, part: part === '기타' ? inferred : part, example: '', translation: '' })
  }
  if (packed.length && extra) {
    for (const sense of senses) {
      if (sense.part !== '기타') continue
      const match = extra.senses.find(row => row.meaning === sense.meaning)
      sense.part = match?.part ?? (extra.parts.length === 1 ? extra.parts[0] : '기타')
    }
  }
  for (const sense of extra?.senses ?? []) {
    if (!includesSense(senses, sense)) senses.push({ ...sense })
    else if (sense.example) {
      const matching = senses.find(row => row.part === sense.part && row.meaning === sense.meaning)
      if (matching && !matching.example) matching.example = sense.example
    }
  }
  // Keep examples next to their own sense and each part together in first-seen order.
  const order = [...new Set(senses.map(s => s.part))]
  senses.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part))
  const related = (field: 'synonyms' | 'antonyms') =>
    [...new Set([...(local?.[field] ?? []), ...(extra?.[field] ?? [])])].slice(0, 10)
  return {
    senses, phonetic: local?.phonetic || ipa || extra?.phonetic || '',
    synonyms: related('synonyms'), antonyms: related('antonyms'),
  }
}

// Show this account's reviewed senses first. Public additions never modify saved words.
export function lookupFor(term: string, saved: Word[], data?: Data, extra?: Extra) {
  const entry = combine(term, data, extra)
  const reviewed = saved.filter(w => w.originalMeaning !== undefined && w.senses)
  if (!reviewed.length) return entry
  const senses = mergeSenses([], reviewed.flatMap(sensesOf))
  const additions = entry.senses.filter(s => s.part !== '기타')
  return { ...entry, phonetic: reviewed[0].phonetic || entry.phonetic,
    senses: mergeSenses(senses, additionalSenses(senses, additions)) }
}

export function combineDetails(local?: Detail, online?: Extra): Extra {
  const english = [...(local?.english ?? [])]
  const seen = new Set(english.map(s => s.part + clean(s.meaning)))
  for (const row of online?.english ?? []) {
    const key = row.part + clean(row.meaning)
    if (!seen.has(key)) { seen.add(key); english.push(row) }
  }
  const union = (field: 'synonyms' | 'antonyms') =>
    [...new Set([...(local?.[field] ?? []), ...(online?.[field] ?? [])])]
  return {
    senses: online?.senses ?? [], english, synonyms: union('synonyms'), antonyms: union('antonyms'),
    phonetic: local?.phonetic || online?.phonetic || '',
    parts: [...new Set([...english.map(s => s.part), ...(online?.parts ?? [])])],
  }
}
