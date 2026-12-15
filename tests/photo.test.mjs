import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLibrary, parseLibrary } from '../src/model.ts'
import { parseData } from '../src/dictionary/lookup.ts'
import { changeTerm, definition, draftFor, listReadings, review, toWords } from '../src/photo/entries.ts'
import { maxRows, textbookRows, withoutStroke } from '../src/photo/layout.ts'

const data = parseData('cedar\t삼나무\tsiːdər\tnoun\n\nThe cedar is green.\t삼나무가 푸르다.\t1\ta\t2\tb')

test('a simple list preserves the headword and pairs it with its own example', () => {
  const readings = listReadings('12. cedar [siːdər] 삼나무\nThe cedar grows fast.\nA totally unrelated sentence.\n02. train\n1234')
  assert.deepEqual(readings, [
    { term: 'cedar', meaning: '삼나무', example: 'The cedar grows fast.' },
    { term: 'train', meaning: '' },
  ])
  assert.equal(listReadings('train\n'.repeat(100)).length, maxRows)
  assert.equal(definition('》가다. 걷다 _'), '가다, 걷다')
})

test('printed meanings and examples win, IPA comes from the offline dictionary', () => {
  const text = { term: 'Cedar', meaning: '삼나무, 백향목', example: 'We planted a cedar.' }
  const entry = draftFor(text, data)
  assert.equal(entry.meaning, text.meaning)
  assert.equal(entry.phonetic, 'siːdər')
  assert.equal(entry.example, text.example)
  assert.equal(entry.translation, '')
  const edited = changeTerm(entry, 'train', text, data)
  assert.equal(edited.example, text.example)
  assert.equal(edited.meaning, text.meaning)
  assert.notEqual(edited.phonetic, entry.phonetic)
  assert.equal(draftFor(text).meaning, text.meaning)
})

test('dictionary suggestions update with the edited term and preserve manual input', () => {
  const source = { term: 'cexxdar' }
  const initial = draftFor(source, data)
  assert.equal(initial.meaning, '')
  const corrected = changeTerm(initial, 'cedar', source, data)
  assert.equal(corrected.meaning, '삼나무')
  assert.equal(corrected.example, 'The cedar is green.')
  assert.equal(corrected.part, '명사')
  const manual = changeTerm({ ...corrected, meaning: '나무' }, 'train', source, data)
  assert.equal(manual.meaning, '나무')
  assert.notEqual(manual.example, corrected.example)
})

test('import checks duplicates per book and preserves order and backup compatibility', () => {
  const lib = emptyLibrary(), book = lib.books[0].id
  const a = draftFor({ term: 'cedar', meaning: '나무, 삼나무' }, data)
  const b = draftFor({ term: 'train' }, data)
  const duplicates = { ...a, term: ' CEDAR ', meaning: '나무,삼나무' }
  const rows = review([a, duplicates, { ...b, selected: false }, b, { ...a, meaning: '' },
    { ...a, term: '123' }, { ...a, example: 'x'.repeat(401) }], [], book)
  assert.deepEqual(rows.map(r => r.ready), [true, false, false, true, false, false, false])
  lib.words = toWords(rows, book)
  assert.deepEqual(parseLibrary(JSON.stringify(lib)).words.map(x => x.term), ['cedar', 'train'])
  assert.equal(review([duplicates], lib.words, book)[0].ready, false)
  assert.equal(review([duplicates], lib.words, 'another')[0].ready, true)
  assert.equal(review([{ ...a, meaning: '다른 뜻' }], lib.words, book)[0].ready, true)
})

test('blank images yield no textbook entries, and cleanup leaves the input intact', () => {
  const width = 128, height = 32
  const blank = new Uint8Array(width*height*4).fill(255)
  assert.deepEqual(textbookRows({ width, height, data: blank }), [])
  const region = { width, height, data: new Uint8Array(width*height).fill(240) }
  assert.equal(withoutStroke(region), undefined)
  region.data.fill(0, width*15+3, width*16-2)
  const cleaned = withoutStroke(region)
  assert.equal(region.data[width*15+20], 0)
  assert.equal(cleaned.data[width*15+20], 240)
})
