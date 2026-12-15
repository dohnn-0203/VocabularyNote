import test from 'node:test'
import assert from 'node:assert/strict'
import { LibrarySync, ApiError, connect } from '../src/cloud/sync.ts'
import { sampleLibrary } from '../src/sample.ts'
import { emptyLibrary, removeBook } from '../src/model.ts'

const revision = 'a'.repeat(64)
const updated = 'b'.repeat(64)

test('a first login does not upload the visitor library', async () => {
  let writes = 0
  const sync = new LibrarySync({
    fetchLibrary: async () => ({ revision: null, library: null }),
    save: async () => { writes++; return revision },
  }, emptyLibrary(), null)
  await sync.run()
  assert.equal(writes, 0)
  assert.equal(sync.snapshot().library.words.length, 0)
  sync.change(prev => ({ ...prev, name: '테스트' }))
  await sync.run()
  assert.equal(writes, 1)
  assert.equal(sync.snapshot().dirty, false)
})

test('the saved snapshot propagates a book deletion to another signed-in tab', async () => {
  const library = sampleLibrary()
  let saved
  const api = {
    save: async (base, next) => { assert.equal(base, revision); saved = next; return updated },
    fetchLibrary: async () => ({ library: saved, revision: updated }),
  }
  const editor = new LibrarySync(api, library, revision)
  const reader = new LibrarySync(api, library, revision)
  const bookId = library.books[1].id
  editor.change(previous => removeBook(previous, bookId))
  await editor.run()
  await reader.run()
  assert.equal(reader.snapshot().library.books.length, 4)
  assert.ok(reader.snapshot().library.words.every(word => word.bookId !== bookId))
  assert.deepEqual(reader.snapshot().library, editor.snapshot().library)
})

test('an edit during an in-flight save is retained and uses the next revision', async () => {
  const results = []
  const sync = new LibrarySync({
    save: async (base, lib) => {
      results.push([base, lib.goal])
      return results.length === 1 ? revision : updated
    },
  }, emptyLibrary(), null)
  sync.change(prev => ({ ...prev, goal: 30 }))
  const first = sync.run()
  assert.equal(sync.run(), first, 'logout can wait for the save already in progress')
  sync.change(prev => ({ ...prev, goal: 40 }))
  await first
  assert.equal(sync.snapshot().phase, 'pending')
  await sync.run()
  assert.deepEqual(results, [[null, 30], [revision, 40]])
  assert.equal(sync.snapshot().phase, 'saved')
})

test('a poll cannot overwrite an edit and the user may choose the server version', async () => {
  const server = { ...emptyLibrary(), name: '다른 기기' }
  const api = { fetchLibrary: async () => ({ revision: updated, library: server }) }
  const sync = new LibrarySync(api, emptyLibrary(), revision)
  const pending = sync.run()
  sync.change(prev => ({ ...prev, name: '현재 기기' }))
  await pending
  assert.equal(sync.snapshot().phase, 'conflict')
  assert.equal(sync.snapshot().library.name, '현재 기기')
  await sync.run()
  assert.equal(sync.snapshot().phase, 'conflict')
  await sync.run('use-cloud')
  assert.equal(sync.snapshot().library.name, '다른 기기')
  assert.equal(sync.snapshot().dirty, false)
})

test('a stale save requires an explicit decision before overwriting', async () => {
  let writes = 0
  const sync = new LibrarySync({
    fetchLibrary: async () => ({ revision: updated, library: emptyLibrary() }),
    save: async base => {
      writes++
      if (base !== updated) throw new ApiError(409)
      return 'c'.repeat(64)
    },
  }, emptyLibrary(), revision)
  sync.change(prev => ({ ...prev, name: 'PC' }))
  await sync.run()
  assert.equal(sync.snapshot().phase, 'conflict')
  await sync.run()
  assert.equal(writes, 1)
  await sync.run('use-device')
  assert.equal(writes, 2)
  assert.equal(sync.snapshot().library.name, 'PC')
  assert.equal(sync.snapshot().dirty, false)
})

test('the browser keeps unsaved edits when authorization expires or a save fails', async () => {
  for (const [code, phase] of [[401,'expired'], [403,'expired'], [413,'full'], [503,'offline'], [422,'invalid']]) {
    const sync = new LibrarySync({ save: async () => { throw new ApiError(code) } }, emptyLibrary(), revision)
    sync.change(prev => ({ ...prev, name: 'local' }))
    await sync.run()
    assert.equal(sync.snapshot().phase, phase)
    assert.equal(sync.snapshot().dirty, true)
    assert.equal(sync.snapshot().library.name, 'local')
  }
})

test('API sends a bearer token only in headers, validates responses and supports unchanged reads', async t => {
  const api = connect('https://example.invalid/library/google', 'test-token')
  const send = t.mock.method(globalThis, 'fetch', async (_url, args) => {
    if (args.method === 'PUT') return Response.json({ revision })
    if (args.headers['If-None-Match']) return new Response(null, { status: 204 })
    return Response.json({ revision, library: {} })
  })
  assert.equal(await api.fetchLibrary(revision), undefined)
  assert.equal(await api.save(null, emptyLibrary()), revision)
  await assert.rejects(api.fetchLibrary(), e => e.status === 422)
  const [url, options] = send.mock.calls[1].arguments
  assert.equal(options.headers.Authorization, 'Bearer test-token')
  assert.equal(options.redirect, 'error')
  assert.ok(!url.includes('test-token') && !options.body.includes('test-token'))
})
