import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleLibrary } from '../src/sample.ts'
import { filterWords, localDate, parseLibrary, questionsFor, record, removeSamples, selectWords } from '../src/model.ts'

test('sample data is complete and survives a JSON round trip', () => {
  const lib = sampleLibrary()
  assert.deepEqual(parseLibrary(JSON.stringify(lib)), lib)
  assert.equal(lib.words.length, 100)
  assert.equal(lib.books.length, 5)
  assert.ok(lib.words.every(w => w.translation && w.example && w.phonetic && w.sample))
  assert.deepEqual(lib.days, {})
})

test('search spans all books and accepts Korean and mixed-case English queries', () => {
  const { words, books } = sampleLibrary()
  assert.equal(selectWords(words, books[0].id, '').length, 40)
  assert.equal(selectWords(words, 'stars', '').length, 14)
  assert.equal(selectWords(words, books[0].id, '  AiSle  ')[0].meaning, '통로')
  assert.equal(selectWords(words, 'all', '뜻밖의 행운')[0].term, 'serendipity')
})

test('filters and sorting do not change the stored order', () => {
  const { words, books } = sampleLibrary()
  const list = selectWords(words, books[0].id, '')
  assert.equal(filterWords(list, '미암기', '최신순', []).length, 24)
  assert.equal(filterWords(list, '암기 완료', '최신순', []).length, 16)
  assert.equal(filterWords(list, '전체', '오래된순', [])[0].term, 'obvious')
  assert.equal(filterWords(list, '전체', '알파벳순', [])[0].term, 'absolutely')
  assert.equal(filterWords(list.slice(0, 2), '전체', '무작위순', [list[1].id, list[0].id])[0], list[1])
  assert.equal(list[0].term, 'serendipity')
})

test('quiz chooses unique options, avoids alternate senses of the target and allows a one-word collection', () => {
  const { words } = sampleLibrary()
  const qs = questionsFor(words, words, 10)
  assert.equal(qs.length, 10)
  assert.equal(new Set(qs.map(q => q.word.id)).size, 10)
  assert.ok(qs.every(q => q.choices.includes(q.word.meaning) && new Set(q.choices).size === 4))
  const single = words[0]
  const choices = questionsFor([single], [single, { ...single, meaning: '동일 단어의 다른 뜻' }], 10)[0].choices
  assert.deepEqual(choices, [single.meaning])
})

test('a wrong answer is saved until a correct quiz response and daily study counts are distinct', () => {
  const lib = sampleLibrary()
  const id = lib.words[0].id
  const date = '2026-12-15'
  let next = record(lib, id, false, 'quiz', date)
  assert.equal(selectWords(next.words, 'wrong', '').length, 1)
  next = record(next, id, true, 'cards', date)
  assert.equal(next.words[0].known, true)
  assert.equal(next.words[0].wrong, true)
  next = record(next, id, true, 'quiz', date)
  assert.equal(selectWords(next.words, 'wrong', '').length, 0)
  assert.deepEqual(next.days[date], { studied: [id], correct: 1, answers: 2 })
  next = record(next, id, true, 'check', '2026-12-16')
  assert.equal(Object.keys(next.days).length, 2)
  assert.equal(localDate(new Date(2026, 0, 1, 0, 1)), '2026-01-01')
})

test('removing examples keeps edited entries and leaves a usable notebook', () => {
  const lib = sampleLibrary()
  assert.equal(removeSamples(lib).books.length, 1)
  assert.equal(removeSamples(lib).words.length, 0)
  lib.words[0].sample = false
  const kept = removeSamples(lib)
  assert.deepEqual(kept.words, [lib.words[0]])
  assert.deepEqual(kept.books, [lib.books[0]])
})

test('rejects malformed backups before replacing the library', () => {
  const lib = sampleLibrary()
  for (const value of [null, {}, { ...lib, books: [] }, { ...lib, goal: -1 },
    { ...lib, words: [...lib.words, lib.words[0]] }, { ...lib, days: { invalid: {} } },
    { ...lib, words: [{ ...lib.words[0], bookId: 'missing' }] }]) {
    assert.throws(() => parseLibrary(JSON.stringify(value)))
  }
})
