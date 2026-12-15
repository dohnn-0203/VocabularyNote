import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import test from 'node:test'
import { memberMiddleware, sqliteStore } from '../server/local.mjs'
import { createMembers, googleVerifier } from '../server/members.mjs'
import { sessionRequest } from '../server/session.mjs'
import { emptyLibrary } from '../src/model.ts'

const owner = 'manager@example.test'
const email = 'reader@example.test'

function setup(t) {
  const store = sqliteStore(':memory:')
  t.after(() => store.close())
  let now = Date.now()
  const admin = randomUUID(), reader = randomUUID()
  const verifyGoogle = async token => {
    if (![admin, reader].includes(token)) return null
    return { email:token === admin ? owner : email, sub:token, expires:now+3600000 }
  }
  const api = createMembers({store, owner, verifyGoogle, clock:() => now})
  const send = (path,bearer,input,method = input ? 'POST' : 'GET',match) => api({path,bearer,input,method,match})
  const list = async () => (await send('admin',admin)).body.members
  const decide = (action,{id,transition}) => send('admin',admin,{action,id,transition})
  return { store, api, send, list, decide, reader, admin, advance() { now += 36000001 } }
}

test('only the configured verified Google identity may inspect and decide requests', async t => {
  const {send,reader,admin,list,decide} = setup(t)
  const login = {intent:'login'}, signup = {intent:'signup'}
  assert.equal((await send('google',admin,login)).body.state,'admin')
  assert.equal((await send('google',reader,{...login,email:owner})).body.state,'guest')
  assert.deepEqual(await list(),[])
  assert.equal((await send('google',reader,signup)).body.state,'pending')
  const [request] = await list()
  assert.equal(request.label,email)
  assert.deepEqual(Object.keys(request).sort(),['changed','id','kind','label','state','transition'])
  for (const bearer of [undefined, reader, randomUUID()]) {
    assert.equal((await send('admin',bearer)).status,403)
    assert.equal((await send('admin',bearer,{...request,action:'approve'})).status,403)
  }
  assert.equal((await decide('reject',request)).body.state,'guest')
  assert.deepEqual(await list(),[])
  assert.equal((await send('google',reader,signup)).body.state,'pending')
  assert.equal((await decide('approve',request)).status,409)
  assert.equal((await decide('approve',(await list())[0])).body.state,'active')
  const {session} = (await send('google',reader,login)).body
  assert.ok(session)
  assert.equal((await send('admin',session)).status,403)
  assert.equal((await send('status',session)).status,204)
  assert.equal((await send('logout',session,{})).status,204)
  assert.equal((await send('library',session)).status,403)
})

test('ID accounts require approval, isolate saves, and lose all sessions on removal', async t => {
  const {store,send,reader,list,decide,advance} = setup(t)
  const password = randomUUID()
  const user = (intent,extra) => send('password',undefined,{intent, username:'학습자.a-1',password,...extra})
  assert.equal((await user('login')).status,401)
  assert.equal((await user('signup',{username:'admin'})).status,400)
  assert.equal((await user('signup',{username:owner})).status,400)
  const short = password.slice(0,5)
  assert.equal((await user('signup',{password:short})).status,400)
  assert.deepEqual((await user('signup',{state:'active'})).body,{state:'pending'})
  assert.deepEqual((await user('login')).body,{state:'pending'})
  assert.equal((await user('signup',{password:randomUUID()})).status,409)
  const [request] = await list()
  const active = (await decide('approve',request)).body
  assert.equal((await user('login',{password:randomUUID()})).status,401)
  const first = (await user('login',{username:'학습자.A-1'})).body.session
  assert.ok(first)
  assert.equal((await send('admin',first)).status,403)
  const library = emptyLibrary()
  library.books[0].name = '여행'
  const save = (session, revision = null) => send('library',session,{library,revision},'PUT')
  const {revision} = (await save(first)).body
  const second = (await user('login')).body.session
  assert.deepEqual((await send('library',second)).body,{revision,library})
  assert.equal((await send('library',second,undefined,'GET','"'+revision+'"')).status,204)
  library.name = '수정'
  assert.equal((await save(second)).status,409)
  const snapshot = store.get(active.id)
  const persisted = JSON.stringify(snapshot)
  assert.ok(!persisted.includes(password) && !persisted.includes(first.split('.')[1]))
  assert.ok(!JSON.stringify(await list()).includes(snapshot.hash))
  await send('google',reader,{intent:'signup'})
  await decide('approve',(await list()).find(m => m.kind === 'google'))
  const other = (await send('google',reader,{intent:'login'})).body.session
  assert.deepEqual((await send('library',other)).body,{revision:null,library:null})
  assert.equal((await decide('remove',active)).body.state,'guest')
  assert.equal(store.put(snapshot,snapshot.tag),false)
  assert.equal((await send('library',first)).status,403)
  assert.equal((await save(second,revision)).status,403)
  assert.equal((await send('status',other)).status,204)
  advance()
  assert.equal((await send('status',other)).status,401)
  assert.deepEqual((await user('login')).body,{state:'guest'})
  assert.deepEqual((await user('signup')).body,{state:'pending'})
  await decide('approve',(await list()).find(m => m.kind === 'password'))
  assert.equal((await send('status',first)).status,403)
  const next = (await user('login')).body.session
  assert.equal((await send('library',next)).body.library.books[0].name,'여행')
})

test('Google verification checks signature, client, issuer, expiry and email verification',async () => {
  const {publicKey,privateKey} = generateKeyPairSync('rsa',{modulusLength:2048})
  const jwk = {...publicKey.export({format:'jwk'}), kid:randomUUID(), alg:'RS256', use:'sig'}
  const client = randomUUID()
  const verify = googleVerifier(client, async () => Response.json({keys:[jwk]}))
  const now = Math.floor(Date.now()/1000)
  const enc = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const make = extra => {
    const body = enc({alg:'RS256',kid:jwk.kid})+'.'+enc({iss:'accounts.google.com',sub:'1',
      aud:client,email:owner,iat:now,exp:now+100,email_verified:true,...extra})
    return body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')
  }
  const valid = make({})
  assert.equal((await verify(valid)).email,owner)
  assert.equal(await verify(valid.slice(0,valid.lastIndexOf('.')+1)+randomUUID()),null)
  for (const claims of [{iss:'invalid'},{aud:'other'},{azp:'other'},{exp:now},{iat:now+600},{email_verified:false}]) {
    assert.equal(await verify(make(claims)),null)
  }
})

test('the local API rejects cross-site requests and limits repeated authentication attempts', async t => {
  const handle = memberMiddleware(() => assert.fail('unexpected request'))
  const host = 'localhost:5173'
  for (const origin of ['https://example.test',undefined]) {
    let status
    await handle({url:'/_local/members/password',method:'POST',socket:{remoteAddress:'127.0.0.1'},
      headers:{host,origin,'sec-fetch-site':'same-origin','content-type':'application/json'}},
      {writeHead(s){status=s},end(){}},() => assert.fail())
    assert.equal(status,403)
  }
  const {send,advance} = setup(t)
  const probe = () => send('google',undefined,{intent:'login'})
  for (let i = 0; i < 30; i++) assert.equal((await probe()).status,401)
  assert.equal((await probe()).status,429)
  advance()
  assert.equal((await probe()).status,401)
})

test('the Google member client only uses its own notebook and reacts to removal', async t => {
  const {api,reader,list,decide} = setup(t)
  let cookie
  globalThis.location = new URL('http://localhost:5173/')
  t.after(() => { delete globalThis.location })
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.ok(url.startsWith('/_local/members/'))
    assert.equal(options.credentials,'same-origin')
    const {status,body,cookie:next} = await sessionRequest(api,{
      path:url.split('/').pop(), method:options.method, input:options.body && JSON.parse(options.body),
      authorization:options.headers.Authorization, match:options.headers['If-None-Match'],
      reference:options.headers['X-VocaNote-Session'], cookie,
    },false)
    if (next) cookie=next.split(';')[0]
    return status === 204 ? new Response(null,{status}) : Response.json(body,{status})
  })
  const {googleMembership} = await import('../src/cloud/members.ts')
  await assert.rejects(googleMembership(reader,'login'),{message:'guest'})
  await assert.rejects(googleMembership(reader,'signup'),{message:'pending'})
  const active = (await decide('approve',(await list())[0])).body
  const session = await googleMembership(reader,'login')
  assert.equal(session.admin, undefined)
  session.sync.change(lib => ({...lib,goal:35}))
  await session.sync.run()
  await session.member.logout()
  const restored = await googleMembership(reader,'login')
  assert.equal(restored.sync.snapshot().library.goal,35)
  await decide('remove',active)
  await restored.member.check()
  assert.ok(restored.member.revoked.aborted)
})
