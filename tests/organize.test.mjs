import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLibrary, record, filterWords, selectWords } from '../src/model.ts'
import { sampleLibrary } from '../src/sample.ts'
import { LibrarySync } from '../src/cloud/sync.ts'
import { bookPath, byPart, matchingBooks, moveBook, progressByBook, removeFolder,
  saveFolder, sections, transferPlan, transferWords } from '../src/organize.ts'

const roundtrip = lib => parseLibrary(JSON.stringify(lib))
const folder = { id: 'set', name: '중급' }
const [a, b, c, d] = ['a', 'b', 'c', 'd']
function setup() {
  const initial = sampleLibrary()
  const words = initial.words.slice(0, 4).map((w, i) => ({
    ...w, id: 'word' + i, term: ['light', 'read', ' LIGHT ', 'brush'][i],
    bookId: i < 2 ? a : b, sample: false, known: true, starred: true,
  }))
  const first = words[0]
  first.part = '명사'
  first.meaning = '빛'
  first.senses = [
    { part: '명사', meaning: '빛', example: 'Turn on the light.', translation: '불을 켜.' },
    { part: '형용사', meaning: '가벼운', example: 'It is light.', translation: '가볍다.' },
  ]
  first.originalMeaning = '광선'
  return record({ ...initial, words, books: [a,b,c,d].map((id,i) => ({ id, name: '노트 ' + id, color: i })) },
    first.id, false, 'quiz', '2026-12-16')
}

test('old backups stay flat and folders survive creation, reassignment, renaming and safe removal', () => {
  const old = roundtrip(setup())
  assert.deepEqual(sections(old)[0].books, old.books)
  const one = saveFolder(old, folder, new Set([a, b]))
  const two = saveFolder(one, {id:'extra',name:'초급'}, new Set([b, c]))
  assert.deepEqual(sections(two).map(s => s.books.map(k => k.id)), [[d],[a],[b,c]])
  const changed = saveFolder(two, { ...folder, name: '기초' }, new Set([a, d]))
  assert.equal(bookPath(changed, changed.books[0]), '기초 / 노트 a')
  assert.deepEqual(roundtrip(changed), changed)
  const removed = removeFolder(changed, folder.id)
  assert.deepEqual(removed.words, old.words)
  assert.deepEqual(removed.days, old.days)
  assert.equal(removed.books[0].folderId, undefined)
  assert.equal(removed.books[1].folderId, 'extra')
  assert.deepEqual(roundtrip(removed), removed)
  assert.equal(old.folders, undefined)
})

test('bad folder references, duplicate IDs and nested folders fail before restore', () => {
  const lib = setup()
  for (const folders of [null, {}, [folder, folder], [{ ...folder, name: ' ' }], [{ ...folder, folderId: 'set' }]]) {
    assert.throws(() => roundtrip({ ...lib, folders }))
  }
  assert.throws(() => roundtrip({ ...lib, books: [{...lib.books[0], folderId: 'missing'}, ...lib.books.slice(1)] }))
})

test('reordering works within a folder, across folders and into an empty section', () => {
  let lib = saveFolder(setup(), folder, new Set())
  const words = lib.words
  lib = moveBook(lib, c, {before:a})
  assert.deepEqual(lib.books.map(x => x.id), [c,a,b,d])
  lib = moveBook(lib, a, { folderId: folder.id })
  lib = moveBook(lib, b, { folderId: folder.id, before:a })
  assert.deepEqual(sections(lib)[1].books.map(x => x.id), [b,a])
  lib = moveBook(lib, b, { folderId: folder.id })
  assert.deepEqual(sections(lib)[1].books.map(x => x.id), [a,b])
  lib = moveBook(lib, b, { before:d })
  assert.deepEqual(sections(lib)[0].books.map(x => x.id), [c,b,d])
  assert.equal(moveBook(lib, a, { before:b, folderId: folder.id }), lib)
  assert.equal(moveBook(lib, a, { folderId: 'missing' }), lib)
  assert.equal(lib.words, words)
  assert.deepEqual(roundtrip(lib), lib)
})

test('moving multiple words preserves IDs, learning history and existing duplicates', () => {
  const lib = setup()
  const ids = new Set(lib.words.map(w => w.id))
  const plan = transferPlan(lib.words, ids, b)
  assert.deepEqual(plan.ready.map(w => w.term), ['read'])
  assert.equal(plan.skipped.length, 3)
  const moved = transferWords(lib, ids, b, 'move')
  assert.equal(moved.words[0], lib.words[0])
  assert.deepEqual(moved.words[1], { ...lib.words[1], bookId:b })
  assert.equal(moved.days, lib.days)
  assert.equal(transferWords(moved, ids, b, 'move'), moved)
  assert.equal(transferWords(lib, ids, 'missing', 'move'), lib)
  const firstTwo = new Set(lib.words.slice(0, 2).map(w => w.id))
  const both = transferWords(lib, firstTwo, c, 'move')
  assert.deepEqual(both.words.slice(0, 2), lib.words.slice(0, 2).map(w => ({...w, bookId:c})))
  assert.equal(both.words[0].wrong, true)
  assert.deepEqual(roundtrip(both).days, lib.days)
})

test('copy uses independent IDs and senses without increasing prior study counts', () => {
  const lib = setup()
  const ids = new Set(lib.words.map(w => w.id))
  const copy = transferWords(lib, ids, c, 'copy')
  const items = selectWords(copy.words, c, '')
  assert.equal(items.length, 3)
  assert.equal(new Set(copy.words.map(w => w.id)).size, 7)
  assert.ok(items.every(w => !w.known && !w.starred && !w.wrong && !w.sample))
  assert.equal(items[0].originalMeaning, '광선')
  assert.deepEqual(items[0].senses, lib.words[0].senses)
  assert.notEqual(items[0].senses[0], lib.words[0].senses[0])
  assert.deepEqual(copy.words.slice(3), lib.words)
  assert.equal(transferWords(copy, ids, c, 'copy'), copy)
  assert.deepEqual(roundtrip(copy).days, lib.days)
})

test('duplicate reports normalize spelling, exclude the current row and preserve book order', () => {
  const lib = setup()
  assert.deepEqual(matchingBooks(lib, ' Light ').map(b => b.id), [a,b])
  assert.deepEqual(matchingBooks(lib, 'light', 'word0').map(b => b.id), [b])
  lib.words[0].term = "don't"
  assert.equal(matchingBooks(lib, 'DON’T')[0].id, a)
  assert.deepEqual(matchingBooks(lib, ''), [])
})

test('progress reflects each whole book and a secondary part matches once without losing other meanings', () => {
  const lib = setup()
  const counts = progressByBook(lib.words)
  assert.deepEqual(counts.get(a), { total:2, known:1 })
  assert.deepEqual(counts.get(b), { total:2, known:2 })
  const words = selectWords(lib.words, 'all', '광선')
  assert.equal(byPart(words, '동사').length, 0)
  assert.deepEqual(filterWords(byPart(words, '형용사'), '미암기', '최신순', []), [lib.words[0]])
  assert.equal(byPart(words, '명사')[0].senses.length, 2)
  assert.equal(byPart(words, ''), words)
})

test('folders and book order propagate with the existing sync payload', async () => {
  const initial = setup()
  const revision = 'a'.repeat(64), updated = 'b'.repeat(64)
  let saved
  const api = {
    save: async (_, lib) => { saved = roundtrip(lib); return updated },
    fetchLibrary: async () => ({ library: saved, revision: updated }),
  }
  const editor = new LibrarySync(api, initial, revision)
  const reader = new LibrarySync(api, initial, revision)
  editor.change(lib => moveBook(saveFolder(lib, folder, new Set([b])), a, { folderId:folder.id, before:b }))
  await editor.run()
  await reader.run()
  const loaded = reader.snapshot().library
  assert.deepEqual(loaded, editor.snapshot().library)
  assert.deepEqual(sections(loaded)[1].books.map(x => x.id), [a,b])
  assert.deepEqual(loaded.days, initial.days)
})
