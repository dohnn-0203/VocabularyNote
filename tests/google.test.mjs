import assert from 'node:assert/strict'
import test from 'node:test'

test('Google login retries a script error and uses a single client across dialogs', async t => {
  globalThis.location = new URL('https://vocanote.pages.dev/')
  t.after(() => {
    delete globalThis.location
    delete globalThis.window
    delete globalThis.document
  })
  const { renderGoogle } = await import('../src/cloud/auth.ts')
  const scripts = [], inits = [], buttons = [], started = []
  const makeButton = () => ({isConnected: true, hasChildNodes: () => false, clientWidth: 290})
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: { append(s) {
      scripts.push(s)
      if (scripts.length === 1) s.onerror()
      else s.onload()
    } },
  }
  globalThis.window = { google: {accounts: {id: {
    initialize: options => inits.push(options),
    renderButton: (button, options) => {
      buttons.push(options)
      button.hasChildNodes = () => true
    },
  }}} }
  const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/signin.json') return Response.json({
      region: 'us-east-1', apiId: 'example123', emailClient: 'demoapp12345',
      googleClient: '123-example.apps.googleusercontent.com',
    })
    assert.equal(options.method, 'GET')
    assert.ok(url.endsWith('/library/google'))
    return Response.json({revision:null,library:null})
  })
  const first = makeButton()
  const start = session => started.push(session)
  const open = el => renderGoogle(el, start, () => {})
  await assert.rejects(open(first))
  await Promise.all([open(first),open(first)])
  assert.equal(buttons.length,1)
  assert.equal(inits.length,1)
  assert.equal(inits[0].auto_select,false)
  const payload = btoa(JSON.stringify({exp: Math.floor(Date.now()/1000)+60,nonce:inits[0].nonce}))
  const complete = button => inits[0].callback({credential: 'test.' + payload + '.test',state:button.state})
  first.isConnected = false
  complete(buttons[0])
  const next = makeButton()
  await open(next)
  assert.equal(inits.length,1)
  assert.equal(scripts.length,2)
  assert.notEqual(buttons[0].state,buttons[1].state)
  complete(buttons[0])
  assert.equal(started.length,0)
  complete(buttons[1])
  complete(buttons[1])
  assert.equal(started.length,1)
  assert.equal((await started[0]).provider,'google')
  assert.equal(network.mock.calls.length,2)
})

test('same-tab Google sign-in clears the fragment, rejects mismatches and restores history once', async t => {
  const storage = new Map()
  let target, reads = 0
  const site = 'https://vocanote.pages.dev/'
  globalThis.location = Object.assign(new URL(site),{assign(url) { target = new URL(url) }})
  globalThis.history = {replaceState(_a,_b,url) {location.href = url}}
  globalThis.sessionStorage = {
    setItem: (k,v) => storage.set(k,v), getItem: k => storage.get(k), removeItem: k => storage.delete(k),
  }
  t.after(() => {
    delete globalThis.location
    delete globalThis.history
    delete globalThis.sessionStorage
  })
  const {googleRedirect,consumeCallback} = await import('../src/cloud/auth.ts')
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    assert.equal(location.hash.includes('id_token'),false)
    if (url === '/signin.json') return Response.json({
      region:'us-east-1',apiId:'example123',emailClient:'demoapp12345',googleClient:'123-example.apps.googleusercontent.com',
    })
    assert.ok(url.endsWith('/library/google'))
    assert.equal(opts.method,'GET')
    reads++
    return Response.json({revision:null,library:null})
  })
  for (const scenario of ['state','nonce','cancel','valid']) {
    location.hash = '#history'
    await googleRedirect()
    assert.equal(target.origin,'https://accounts.google.com')
    const args = target.searchParams
    assert.equal(args.get('redirect_uri'),site)
    assert.equal(args.get('response_type'),'id_token')
    assert.equal(args.get('response_mode'),'fragment')
    assert.equal(args.get('scope'),'openid email')
    const state = scenario === 'state' ? 'wrong' : args.get('state')
    const nonce = scenario === 'nonce' ? 'wrong' : args.get('nonce')
    const payload = Buffer.from(JSON.stringify({exp:Date.now()/1000+60,nonce})).toString('base64url')
    const fragment = scenario === 'cancel' ? '#error=access_denied&state='+state :
      '#state='+state+'&id_token=test.'+payload+'.test'
    location.hash = fragment
    const pending = consumeCallback()
    assert.equal(location.href,site)
    assert.equal(storage.size,0)
    if (scenario === 'valid') {
      assert.equal((await pending).provider,'google')
      assert.equal(location.hash,'#history')
      location.hash = fragment
      await assert.rejects(consumeCallback())
    } else {
      await assert.rejects(pending)
      assert.equal(reads,0)
    }
  }
  assert.equal(reads,1)
})
