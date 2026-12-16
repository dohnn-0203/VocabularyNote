import type { Sense } from '../model.ts'

const labels: Record<string, string> = {
  n: '명사', v: '동사', a: '형용사', r: '부사', p: '전치사', c: '접속사', o: '대명사', x: '표현',
}

export type Detail = {
  english: Sense[], phonetic: string, synonyms: string[], antonyms: string[], roots: string[],
}

export function decodeSense(row: string, pairs?: Map<string, Pick<Sense, 'example' | 'translation'>>): Sense {
  const [tag, meaning, example = '', translation = ''] = row.split('|')
  const pair = example.startsWith('@') ? pairs?.get(example.slice(1)) : undefined
  return {
    part: labels[tag] ?? '기타', meaning,
    example: pair?.example ?? (example.startsWith('@') ? '' : example),
    translation: pair?.translation ?? translation,
  }
}

// Keep the serialized rows until lookup. The Korean search index includes every POS.
export function extendIndex(index: Map<string, string[]>, text: string, curated: ReadonlyMap<string, unknown>) {
  for (const line of text.trim().split('\n')) {
    const [word, ipa, ...rows] = line.split('\t')
    if (!rows.length) continue
    const existing = index.get(word)
    const meanings = curated.has(word) && existing ? existing[0].split(', ') : []
    for (const row of rows) {
      const gloss = row.split('|', 2)[1]
      if (gloss) meanings.push(...gloss.split(', '))
    }
    index.set(word, [[...new Set(meanings)].join(', '), ipa || existing?.[1] || '', labels[rows[0][0]] ?? '기타', ...rows])
  }
}

const words = (list: string) => list.split(',').filter(Boolean)

// Leading newline makes the match exact even for a one-letter query.
export function parseDetail(text: string, term: string): Detail | undefined {
  if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(term)) return
  const marker = term + '\t'
  const start = text.startsWith(marker) ? 0 : text.indexOf('\n' + marker) + 1
  if (!start && !text.startsWith(marker)) return
  const end = text.indexOf('\n', start)
  const [, phonetic, syn, ant, roots, ...rows] = text.slice(start, end < 0 ? undefined : end).split('\t')
  return { phonetic, synonyms: words(syn), antonyms: words(ant), roots: words(roots),
    english: rows.map(row => decodeSense(row)) }
}

export async function readPack(name: string) {
  const inline = document.getElementById('offline-' + name)
  if (inline?.textContent) return JSON.parse(inline.textContent) as string
  if (location.protocol === 'file:') throw Error('Missing offline dictionary')
  const path = name === 'dictionary' ? './dictionary.tsv' : './lexicon/' + name + '.tsv'
  const response = await fetch(path, { mode: 'same-origin', credentials: 'omit', redirect: 'error' })
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error('Dictionary unavailable')
  return (await response.text()).replaceAll('\r', '')
}

// Cache just two initials, rather than retaining every English definition on mobile.
const packs = new Map<string, Promise<string>>()
export async function loadDetail(term: string) {
  if (!/^[a-z]+(?:[ '-][a-z]+)*$/.test(term)) return
  const initial = term[0]
  let request = packs.get(initial)
  if (!request) {
    if (packs.size >= 2) packs.delete(packs.keys().next().value!)
    request = readPack(initial).catch(error => {
      if (packs.get(initial) === request) packs.delete(initial)
      throw error
    })
    packs.set(initial, request)
  }
  return parseDetail(await request, term)
}
