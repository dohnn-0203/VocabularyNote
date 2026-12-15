import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'vite'

// Bundle the actual client with test-only public IDs. All external calls are replaced in memory.
test('owner login requires matching PKCE state, nonce and a successful library read', async t => {
  const bundle = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [],
    build: { minify: false, write: false, lib: { entry: 'src/cloud/auth.ts', formats: ['es'] } },
  })
  let target
  const session = new Map()
  const callback = 'https://dohnn-0203.github.io/VocabularyNote/'
  globalThis.location = { ...Object.fromEntries(['origin', 'pathname'].map(k => [k, new URL(callback)[k]])),
    assign: url => { target = new URL(url) }, search: '' }
  globalThis.history = { replaceState: () => { location.search = '' } }
  globalThis.sessionStorage = {
    setItem: (key, v) => session.set(key, v), getItem: key => session.get(key), removeItem: key => session.delete(key),
  }
  const device = new Map()
  const settings = JSON.stringify({ region: 'us-east-1', apiId: 'example123', emailClient: 'exampleuserclient',
    googleClient: '100-example.apps.googleusercontent.com' })
  globalThis.localStorage = { getItem: key => device.get(key) ?? null }
  const source = bundle[0].output[0].code
  const authModule = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
  const guest = await import(authModule + '#guest')
  await assert.rejects(guest.emailLogin())
  assert.equal(guest.consumeCallback(), undefined)
  device.set('vocanote.connection.v1', settings)
  const auth = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
  let badNonce = false
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/oauth2/token')) {
      assert.equal(options.body.get('redirect_uri'), callback)
      const digest = await crypto.subtle.digest('SHA-256', Buffer.from(options.body.get('code_verifier')))
      assert.equal(Buffer.from(digest).toString('base64url'), target.searchParams.get('code_challenge'))
      const payload = { nonce: badNonce ? 'other' : target.searchParams.get('nonce'), exp: Date.now()/1000 + 3600 }
      return Response.json({ id_token: 'test.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.test' })
    }
    assert.ok(url.endsWith('/library/email'))
    return Response.json({ revision: null, library: null })
  })
  assert.equal(device.size, 1)
  await auth.emailLogin()
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256')
  location.search = '?code=fake&state=wrong'
  await assert.rejects(auth.consumeCallback())
  assert.equal(mock.mock.calls.length, 0)
  assert.equal(session.size, 0)
  for (const invalid of [true, false]) {
    badNonce = invalid
    await auth.emailLogin()
    location.search = '?code=fake&state=' + target.searchParams.get('state')
    if (invalid) await assert.rejects(auth.consumeCallback())
    else {
      const owner = await auth.consumeCallback()
      assert.equal(owner.provider, 'email')
      assert.equal(owner.sync.snapshot().library.words.length, 0)
    }
    assert.equal(location.search, '')
    assert.equal(session.size, 0)
  }
  assert.equal(mock.mock.calls.length, 3)

  let google
  globalThis.document = {
    createElement: () => ({}),
    head: { append: script => script.onload() },
  }
  globalThis.window = { google: { accounts: { id: {
    initialize: args => { google = args }, renderButton: () => {},
  } } } }
  let result
  const element = { isConnected: true, hasChildNodes: () => false, clientWidth: 320 }
  await auth.renderGoogle(element, pending => { result = pending })
  assert.equal(google.client_id, '100-example.apps.googleusercontent.com')
  const payload = { nonce: google.nonce, exp: Date.now()/1000 + 3600 }
  const credential = 'test.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.test'
  mock.mock.mockImplementation(async () => new Response(null, { status: 403 }))
  google.callback({ credential })
  await assert.rejects(result, error => error.status === 403)
  mock.mock.mockImplementation(async url => {
    assert.ok(url.endsWith('/library/google'))
    return Response.json({ revision: null, library: null })
  })
  google.callback({ credential })
  assert.equal((await result).provider, 'google')
  assert.equal(session.size, 0)
})
