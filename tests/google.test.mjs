import assert from 'node:assert/strict'
import test from 'node:test'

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
    if (url.endsWith('/members/google')) {
      assert.equal(opts.method,'POST')
      if (JSON.parse(opts.body).intent === 'signup') return Response.json({state:'pending'})
      return Response.json({state:'admin',provider:'google',reference:crypto.randomUUID(),expires:Date.now()+36000000,label:''})
    }
    assert.equal(url,'/api/members/library')
    assert.equal(opts.credentials,'same-origin')
    assert.equal(opts.headers.Authorization,undefined)
    assert.ok(opts.headers['X-VocaNote-Session'])
    assert.equal(opts.method,'GET')
    reads++
    return Response.json({revision:null,library:null})
  })
  for (const scenario of ['state','nonce','cancel','signup','valid','books']) {
    location.hash = scenario === 'books' ? '#books' : '#history'
    await googleRedirect(scenario === 'signup' ? 'signup' : 'login')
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
    if (scenario === 'valid' || scenario === 'books') {
      const session = await pending
      assert.equal(session.provider,'google')
      assert.ok(session.admin)
      assert.equal(location.hash,scenario === 'books' ? '' : '#history')
      location.hash = fragment
      await assert.rejects(consumeCallback())
    } else {
      await assert.rejects(pending, scenario === 'signup' ? {message:'pending'} : undefined)
      assert.equal(reads,0)
    }
  }
  assert.equal(reads,2)
})
