import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { combine, combineDetails, findMatches, isEnglish, loadData, lookupFor, parseData, previewMeaning } from '../src/dictionary/lookup.ts'
import { loadDetail, parseDetail, readPack } from '../src/dictionary/lexicon.ts'
import { collectWord, withSenses } from '../src/senses.ts'
import { questionsFor, isCorrect } from '../src/quiz.ts'
import { emptyLibrary, parseLibrary, parts, splitMeanings } from '../src/model.ts'
import { lexicons } from '../tools/lexicon-assets.mjs'

const raw = readFileSync('public/dictionary.tsv', 'utf8')
const pack = name => readFileSync('public/lexicon/' + name + '.tsv', 'utf8')
const data = parseData(raw, pack('ko'))

test('all 10,000 distinct ranked entries open with a tagged Korean gloss, example and translation', () => {
  const entries = readFileSync('tools/common-entries.tsv', 'utf8').trimEnd().split('\n')
  const seen = new Set()
  let previous = 0
  for (const row of entries) {
    const [rank, term, method, ...pairs] = row.split('\t')
    assert.ok(Number(rank) > previous && /^[a-z]+$/.test(term) && !seen.has(term), term)
    previous = Number(rank)
    seen.add(term)
    assert.ok(['linked', 'manual'].includes(method) && pairs.length > 0)
    for (const item of pairs) {
      const [tag, gloss, en, ko] = item.split('|')
      const ref = en.startsWith('@') ? data.pairsById.get(en.slice(1)) : undefined
      assert.ok(tag !== '?' && /[가-힣]/.test(gloss) && /[a-z]/i.test(ref?.example || en) &&
        /[가-힣]/.test(ref?.translation || ko || ''), term)
    }
    const { senses } = lookupFor(term, [], data)
    const first = senses[0]
    assert.ok(first && first.part !== '기타' && /[가-힣]/.test(first.meaning) &&
      /[a-z]/i.test(first.example) && /[가-힣]/.test(first.translation), term)
    const options = senses.flatMap(s => splitMeanings(s.meaning).map(g => s.part + '\t' + g))
    assert.equal(new Set(options).size, options.length, term)
  }
  assert.equal(seen.size, 10000)
  for (const word of ['two', 'plant', 'material', 'book', 'charge', 'adapt', 'above']) assert.ok(seen.has(word))
})

test('collecting material saves all parts and examples and accepts each gloss in a quiz', () => {
  const lib = emptyLibrary()
  const entry = lookupFor('material', [], data)
  const word = collectWord([], lib.books[0].id, 'material', entry)
  const saved = parseLibrary(JSON.stringify({ ...lib, words: [word] }))
  assert.deepEqual(saved.words[0].senses, entry.senses)
  assert.equal(word.phonetic, entry.phonetic)
  assert.ok(word.senses.length > 3)
  assert.deepEqual([...new Set(word.senses.map(s => s.part))], ['명사', '형용사'])
  const [q] = questionsFor(saved.words, saved.words, 1, { format: 'typing', target: 'meaning' })
  for (const answer of ['재료', '물질', '원료', '자료', '물질적인', '물질의', '중요한', '중대한']) {
    assert.ok(isCorrect(q, answer), answer)
  }
  assert.equal(isCorrect(q, '모래'), false)
})

test('recollecting expands a partial synonym, preserves personal edits and never changes another book', () => {
  const entry = lookupFor('material', [], data)
  const partial = { ...entry.senses[0], meaning: '물질' }
  const personal = { part: '명사', meaning: '직물', example: 'Soft material.', translation: '부드러운 직물.' }
  const previous = withSenses({ id: 'saved', term: 'Material', bookId: 'a', phonetic: 'custom',
    known: true, wrong: true, starred: true }, [partial, personal, { ...partial, meaning: '원료' }])
  const other = collectWord([previous], 'b', 'material', entry)
  assert.notEqual(other.id, previous.id)
  assert.equal(other.bookId, 'b')
  assert.deepEqual(other.senses, entry.senses)
  const updated = collectWord([other, previous], 'a', 'material', entry)
  for (const k of ['id', 'term', 'bookId', 'known', 'wrong', 'starred', 'phonetic']) assert.equal(updated[k], previous[k])
  assert.deepEqual(updated.senses, [entry.senses[0], personal, ...entry.senses.slice(1)])
  assert.equal(previous.senses[0].meaning, '물질')
  assert.equal(collectWord([updated], 'a', 'material', entry), updated)
})

test('one action keeps every definition even if the display is filtered, collapsed or the summary is long', () => {
  const entry = lookupFor('run', [], data)
  const lib = emptyLibrary()
  const first = collectWord([], lib.books[0].id, 'run', entry)
  assert.ok(first.senses.some(s => s.part === '명사'))
  assert.deepEqual(first.senses, entry.senses)
  const long = { phonetic: '', senses: Array.from({ length: 25 }, (_, i) => ({
    part: '동사', meaning: 'a detailed definition ' + i, example: 'sentence ' + i, translation: '',
  })) }
  const second = collectWord([first], lib.books[0].id, 'test', long)
  const saved = parseLibrary(JSON.stringify({ ...lib, words: [first, second] }))
  assert.deepEqual(saved.words[1].senses, long.senses)
  assert.equal(collectWord(saved.words, second.bookId, 'test', long), saved.words[1])
})

test('short spellings and different parts of speech keep distinct examples', () => {
  const note = combine('note', data).senses
  assert.ok(note.some(s => s.part === '동사' && /유의하다/.test(s.meaning)))
  for (const sense of note) assert.match(sense.example, /\bnote\b/i)
  const turn = combine('turn', data).senses
  assert.ok(turn.some(s => s.part === '동사' && /Turn left/.test(s.example)))
  assert.ok(turn.some(s => s.part === '명사' && /your turn/.test(s.example)))
  const wet = combine('wet', data).senses
  assert.ok(wet.some(s => s.part === '형용사' && /are wet/.test(s.example)))
  assert.ok(wet.some(s => s.part === '동사' && /Wet the cloth/.test(s.example)))
})

test('removing duplicate glosses cannot move a running example to the flow of water', () => {
  const actual = combine('run', data).senses
  const flow = actual.find(s => s.meaning === '흐르다')
  assert.match(flow.translation, /흐른다/)
  const overlap = parseData(raw, 'run\t\tv|뛰다, 흐르다|Run fast!|빨리 뛰어!')
  const remaining = combine('run', overlap).senses.find(s => s.meaning === '흐르다')
  assert.equal(remaining.example, '')
  assert.equal(remaining.translation, '')
})

test('public Korean vocabulary is available without a notebook, including all parts and examples', () => {
  const entry = lookupFor('plant', [], data)
  assert.ok(entry.senses.some(s => s.part === '동사' && s.meaning.includes('심다')))
  const plant = entry.senses.find(s => s.part === '명사' && s.meaning.includes('식물'))
  assert.match(plant.example, /plants/)
  assert.match(plant.translation, /화초/)
  assert.ok(findMatches(data, '항소하다', 40).includes('appeal'))
  assert.match(previewMeaning(data, 'appeal', '항소하다'), /^항소하다, /)
  assert.equal(previewMeaning(data, 'appeal', 'app'), data.index.get('appeal')[0])
  const spring = combine('spring', data)
  assert.ok(spring.senses.some(s => s.meaning.includes('용수철') && s.translation.includes('용수철')))
  assert.ok(spring.senses.every(s => !s.meaning.includes('용수철') || !s.translation.includes('봄')))
  assert.ok(combine('korean', data).senses.some(s => s.part === '명사' && s.meaning === '한국어'))
  const word = withSenses({ term: 'plant' }, entry.senses)
  const [q] = questionsFor([word], [word], 1, { target: 'meaning', format: 'typing' })
  for (const answer of ['심다', '식물', '화초', '공장']) assert.ok(isCorrect(q, answer))
  assert.equal(isCorrect(q, '모래'), false)
})

test('every Korean entry decodes, references resolve and the base index remains searchable', () => {
  for (const term of parseData(raw).index.keys()) assert.ok(data.index.has(term), term)
  let tagged = 0, multi = 0, examples = 0, refs = 0
  for (const [term, [, , , ...rows]] of data.index) {
    const { senses, phonetic } = combine(term, data)
    assert.ok(isEnglish(term) && senses.length && phonetic.length <= 120, term)
    const tags = new Set()
    for (const s of senses) {
      assert.ok(parts.includes(s.part) && /[가-힣]/.test(s.meaning) && s.meaning.length <= 250, term)
      assert.ok(s.example.length <= 400 && s.translation.length <= 400, term)
      if (s.part !== '기타') tags.add(s.part)
    }
    for (const row of rows) {
      const ref = row.split('|')[2]
      if (ref?.startsWith('@')) {
        const pair = data.pairsById.get(ref.slice(1))
        assert.ok(pair?.example && pair.translation && pair.koId, term)
        refs++
      }
    }
    if (tags.size) tagged++
    if (tags.size > 1) multi++
    if (senses.some(s => s.example)) examples++
  }
  assert.ok(data.expanded && data.index.size >= 72000)
  assert.ok(tagged >= 57000 && multi >= 2300 && examples >= 7500 && refs > 1000)
})

test('English details keep the original definition-example pairing and separate Korean meanings', () => {
  const river = parseDetail(pack('r'), 'river')
  assert.match(river.english[0].meaning, /stream/)
  assert.match(river.english[0].example, /river/)
  const extra = combineDetails(river)
  assert.ok(combine('river', data, extra).senses.every(s => /[가-힣]/.test(s.meaning)))
  const a = pack('a')
  assert.ok(parseDetail(a, 'adapt').synonyms.includes('accommodate'))
  assert.ok(parseDetail(a, 'advantage').antonyms.includes('disadvantage'))
  assert.deepEqual(parseDetail(pack('w'), 'went').roots, ['go'])
  assert.equal(parseDetail('plant\t\t\t\t\tn|a plant\n', 'ant'), undefined)
  assert.equal(parseDetail(a, '../a'), undefined)
})

test('all offline English assets are searchable by initial and inflections link to real entries', () => {
  let terms = 0, definitions = 0, examples = 0, roots = 0
  assert.equal(lexicons.length, 27)
  for (const name of lexicons.filter(x => x !== 'ko')) {
    let previous = ''
    for (const line of pack(name).trimEnd().split('\n')) {
      const term = line.split('\t', 1)[0]
      assert.ok(term[0] === name && isEnglish(term) && previous < term, term)
      previous = term
      const result = parseDetail(line, term)
      assert.ok(result.english.length || result.roots.length, term)
      for (const root of result.roots) assert.ok(data.index.has(root) && root !== term, term)
      if (result.roots.length) roots++
      if (result.english.length) terms++
      if (result.english.some(s => s.example)) examples++
      for (const s of result.english) {
        assert.ok(s.part !== '기타' && s.meaning && s.meaning.length <= 250 && s.example.length <= 400, term)
        definitions++
      }
    }
  }
  assert.ok(terms >= 110000 && definitions >= 160000 && examples >= 21000 && roots >= 33000)
})

test('only the requested initial is read, same-origin without credentials, with a base-only fallback', async t => {
  const requests = []
  globalThis.location = { protocol: 'https:' }
  globalThis.document = { getElementById: () => null }
  t.after(() => { delete globalThis.location; delete globalThis.document })
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.deepEqual(init, { mode: 'same-origin', credentials: 'omit', redirect: 'error' })
    requests.push(path)
    if (path === './lexicon/ko.tsv') return new Response('<html>', { headers: { 'Content-Type': 'text/html' } })
    if (path === './dictionary.tsv') return new Response(raw)
    assert.equal(path, './lexicon/a.tsv')
    return new Response(pack('a'))
  })
  assert.equal(await loadDetail('../private'), undefined)
  const [one, two] = await Promise.all([loadDetail('adapt'), loadDetail('advantage')])
  assert.ok(one.english.length && two.english.length)
  assert.deepEqual(requests, ['./lexicon/a.tsv'])
  const base = await loadData()
  assert.equal(base.expanded, false)
  assert.ok(base.index.has('plant'))
  location.protocol = 'file:'
  document.getElementById = id => id === 'offline-w' ? { textContent: JSON.stringify(pack('w')) } : null
  assert.deepEqual((await loadDetail('went')).roots, ['go'])
  await assert.rejects(readPack('ko'), /Missing offline/)
  assert.equal(requests.length, 3)
})
