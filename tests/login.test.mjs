import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'vite'

// Bundle the actual client with test-only public IDs. All external calls are replaced in memory.
test('owner login requires matching PKCE state, nonce and a successful library read', async t => {
  const bundle = await build({
    configFile: false,
    logLevel: 'silent',
    build: { minify: false, write: false, lib: { entry: 'src/cloud/auth.ts', formats: ['es'] } },
  })
  let target
  const session = new Map()
  const callback = 'http://localhost:5173/'
  globalThis.location = { ...Object.fromEntries(['origin', 'pathname'].map(k => [k, new URL(callback)[k]])),
    assign: url => { target = new URL(url) }, hash: '', search: '' }
  globalThis.history = { replaceState: (_, __, url) => {
    location.search = ''
    location.hash = new URL(url, callback).hash
  } }
  globalThis.sessionStorage = {
    setItem: (key, v) => session.set(key, v), getItem: key => session.get(key), removeItem: key => session.delete(key),
  }
  const settings = JSON.stringify({ region: 'us-east-1', apiId: 'example123', emailClient: 'exampleuserclient',
    googleClient: '100-example.apps.googleusercontent.com' })
  const source = bundle[0].output[0].code
  const auth = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))
  let badNonce = false
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/_local/login') {
      assert.equal(options.mode, 'same-origin')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.cache, 'no-store')
      return new Response(settings, { headers: { 'content-type': 'application/json' } })
    }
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
  assert.equal(mock.mock.calls.length, 0)
  await auth.emailLogin()
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256')
  location.search = '?code=fake&state=wrong'
  await assert.rejects(auth.consumeCallback())
  assert.equal(mock.mock.calls.length, 1)
  assert.equal(session.size, 0)
  for (const invalid of [true, false]) {
    badNonce = invalid
    location.hash = '#history'
    await auth.emailLogin()
    location.hash = ''
    location.search = '?code=fake&state=' + target.searchParams.get('state')
    if (invalid) await assert.rejects(auth.consumeCallback())
    else {
      const owner = await auth.consumeCallback()
      assert.equal(owner.provider, 'email')
      assert.equal(owner.sync.snapshot().library.words.length, 0)
    }
    assert.equal(location.search, '')
    assert.equal(location.hash, invalid ? '' : '#history')
    assert.equal(session.size, 0)
  }
  assert.equal(mock.mock.calls.length, 4)

  // The local site uses the same full-page sign-in as the public site, with no Google SDK.
  let logoutHash, priorState
  for (const accepted of [false, true]) {
    await auth.googleRedirect()
    assert.equal(target.origin, 'https://accounts.google.com')
    assert.equal(target.searchParams.get('redirect_uri'), callback)
    assert.equal(target.searchParams.get('client_id'), '100-example.apps.googleusercontent.com')
    const state = target.searchParams.get('state')
    assert.ok(state && state !== priorState)
    priorState = state
    const payload = { nonce: target.searchParams.get('nonce'), exp: Date.now()/1000 + 3600 }
    const credential = 'test.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.test'
    mock.mock.mockImplementation(async url => {
      if (url === '/_local/members/google') return Response.json({state:'admin',provider:'google',
        reference:crypto.randomUUID(),expires:Date.now()+36000000,label:''})
      assert.equal(url,'/_local/members/library')
      if (!accepted) return new Response(null, { status: 403 })
      return Response.json({ revision: null, library: null })
    })
    location.hash = '#state=' + state + '&id_token=' + credential
    const result = auth.consumeCallback()
    assert.equal(location.hash, '')
    if (accepted) assert.equal((await result).provider, 'google')
    else await assert.rejects(result, error => error.status === 403)
    assert.equal(session.size, 0)
  }
  location.reload = () => { logoutHash = location.hash }
  await auth.signOut('google')
  assert.equal(logoutHash, '')
})
