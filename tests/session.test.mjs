import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { sqliteStore } from '../server/local.mjs'
import { createMembers } from '../server/members.mjs'
import { memberGateway } from '../server/pages.mjs'
import { localOwnerLibrary } from '../server/owner.mjs'

const origin = 'https://vocanote.pages.dev'
const hour = 3600000
const manager = 'manager@example.test'

async function setup(t) {
  const start = Date.now()
  let now = start, cookie = '', lastSet
  const proof = randomUUID(), reader = randomUUID()
  const accounts = sqliteStore(':memory:')
  const ownerLibrary = {request:async () => ({status:200,body:{library:null,revision:null}})}
  const service = createMembers({store:accounts,owner:manager,ownerLibrary,clock:()=>now,
    verifyGoogle: async token => now < start + hour && [proof,reader].includes(token)
      ? {sub:token,email:token === proof ? manager : 'reader@example.test',expires:start+hour} : null})
  const gateway = memberGateway('https://example.test/members/', async (url,opts) => {
    const {headers,method,body} = opts
    assert.equal(opts.redirect,'manual')
    assert.equal(headers.has('cookie'),false)
    const result = await service({path:url.split('/').pop(),method,input:body && JSON.parse(body),
      match:headers.get('if-none-match'),bearer:headers.get('authorization')?.slice(7)})
    return result.status===204 ? new Response(null,{status:204}) : Response.json(result.body,{status:result.status})
  })
  const storage = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key) ?? null, setItem:(k,v)=>storage.set(k,v), removeItem:key=>storage.delete(key),
  }})
  globalThis.location = new URL(origin)
  t.after(()=>{
    accounts.close()
    delete globalThis.location
    if (previous) Object.defineProperty(globalThis,'localStorage',previous)
    else delete globalThis.localStorage
  })
  t.mock.method(globalThis,'fetch',async (path,opts) => {
    assert.equal(opts.credentials,'same-origin')
    if (!path.endsWith('/google')) assert.equal(opts.headers.Authorization,undefined)
    const headers = {...opts.headers,origin,cookie,'sec-fetch-site':'same-origin'}
    const response = await gateway.fetch(new Request(origin+path,{...opts,headers}))
    assert.match(response.headers.get('cache-control'),/no-store/)
    if (response.headers.has('set-cookie')) {
      lastSet = response.headers.get('set-cookie')
      cookie = lastSet.split(';')[0]
    }
    if (response.status===200) assert.equal(Object.hasOwn(await response.clone().json(),'session'),false)
    return response
  })
  const client = await import('../src/cloud/members.ts')
  return {start,proof,reader,service,storage,client,at:ms=>{now=start+ms},
    last:()=>lastSet, cookie:()=>cookie, use:value=>{cookie=value},
    async approve(){
      const {body:{members}} = await service({path:'admin',bearer:proof,method:'GET'})
      assert.equal(members.length,1)
      const reply = await service({path:'admin',bearer:proof,method:'POST',input:{...members[0],action:'approve'}})
      assert.equal(reply.status,200)
    },
  }
}

for (const who of ['password','google','admin']) {
  test(who+' survives refresh past one hour but expires exactly ten hours after authentication', async t=>{
    const {client,proof,reader,storage,last,start,approve,at} = await setup(t)
    const password = randomUUID()
    const login = intent => who === 'password' ? client.passwordLogin('test.user',password,intent)
      : client.googleMembership(who==='admin'?proof:reader,intent)
    if (who!=='admin') {
      await assert.rejects(login('signup'),{message:'pending'})
      assert.equal(last(),undefined)
      await approve()
    }
    const session = await login('login')
    assert.equal(session.expires,start+10*hour)
    assert.ok(last().startsWith('__Host-vocanote='))
    for (const attr of ['Path=/','HttpOnly','SameSite=Strict','Secure','Max-Age=36000']) {
      assert.ok(last().split('; ').includes(attr))
    }
    assert.deepEqual([...storage],[[client.sessionKey,session.member.reference]])
    assert.equal(session.member.reference.length,36)
    if (who!=='admin') {
      session.sync.change(lib=>({...lib,goal:41}))
      await session.sync.run()
      assert.equal(session.sync.snapshot().phase,'saved')
    }
    const cookie = last()
    for (const ms of [0,hour+1,10*hour-1]) {
      at(ms)
      const next = await client.restoreSession()
      assert.equal(next.expires,session.expires)
      assert.equal(next.provider,session.provider)
      assert.equal(next.member.reference,session.member.reference)
      if (who==='admin') assert.deepEqual(await next.admin.list(),[])
      else assert.equal(next.sync.snapshot().library.goal,41)
      assert.ok(last()===cookie)
    }
    at(10*hour)
    await session.member.check()
    assert.ok(session.member.revoked.aborted)
    assert.equal(storage.size,0)
    storage.set(client.sessionKey,session.member.reference)
    assert.equal(await client.restoreSession(),undefined)
    assert.equal(storage.size,0)
    if (session.admin) await assert.rejects(session.admin.list(),{message:'expired'})
  })
}

test('an open tab signs out at the original deadline, including when a sleeping device wakes',async t=>{
  const {client,proof,start,at,storage} = await setup(t)
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  t.after(()=>{delete globalThis.window;delete globalThis.document})
  const session = await client.googleMembership(proof,'login')
  at(10*hour-500)
  const restored = await client.restoreSession()
  const events = []
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:start+10*hour-500})
  client.watchSession(restored,reason=>events.push(reason))
  t.mock.timers.tick(499)
  assert.deepEqual(events,[])
  t.mock.timers.tick(1)
  assert.deepEqual(events,['expired'])
  assert.equal(storage.size,0)
  t.mock.timers.setTime(start)
  client.watchSession(session,reason=>events.push(reason))
  t.mock.timers.setTime(start+11*hour)
  window.dispatchEvent(new Event('pageshow'))
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(events,['expired','expired'])
})

test('logout invalidates a saved cookie and a stale tab cannot overwrite another account',async t=>{
  const {client,proof,reader,approve,cookie,use,last,storage} = await setup(t)
  await assert.rejects(client.googleMembership(reader,'signup'),{message:'pending'})
  await approve()
  const first = await client.googleMembership(reader,'login')
  const owner = await client.googleMembership(proof,'login')
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  const events = []
  const stop = client.watchSession(first,reason=>events.push(reason))
  t.after(()=>{stop();delete globalThis.window;delete globalThis.document})
  window.dispatchEvent(Object.assign(new Event('storage'),{key:client.sessionKey,newValue:owner.member.reference}))
  assert.deepEqual(events,['other-tab'])
  assert.equal(storage.get(client.sessionKey),owner.member.reference)
  const saved = cookie()
  first.sync.change(lib=>({...lib,goal:50}))
  await first.sync.run()
  assert.ok(first.member.revoked.aborted)
  await assert.rejects(first.member.logout(),{message:'invalid'})
  assert.ok(cookie()===saved)
  assert.ok((await client.restoreSession()).admin)
  await owner.member.logout()
  assert.ok(last().includes('Max-Age=0'))
  assert.equal(client.restoreSession(),undefined)
  use(saved)
  storage.set(client.sessionKey,owner.member.reference)
  assert.equal(await client.restoreSession(),undefined)
  assert.equal(storage.size,0)
})

test('the gateway rejects cross-site and unbound requests before contacting the server',async ()=>{
  const gateway = memberGateway('https://example.test/',()=>assert.fail())
  const check = async (site,headers) => (await gateway.fetch(new Request(site+'/api/members/session',{headers}))).status
  assert.equal(await check(origin,{'sec-fetch-site':'cross-site'}),403)
  assert.equal(await check('https://example.test',{'sec-fetch-site':'same-origin'}),403)
  assert.equal(await check(origin,{'sec-fetch-site':'same-origin',origin:'https://example.test'}),403)
  assert.equal(await check(origin,{'sec-fetch-site':'same-origin','X-VocaNote-Session':randomUUID()}),401)
})

test('Pages rejects upstream redirects without following them or forwarding any response headers',async ()=>{
  let calls=0
  const gateway=memberGateway('https://example.test/members/',async (url,opts)=>{
    calls++
    assert.equal(url,'https://example.test/members/google')
    assert.equal(opts.redirect,'manual')
    return Response.redirect('https://other.example.test/',307)
  })
  const response=await gateway.fetch(new Request(origin+'/api/members/google',{
    method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json',
      authorization:'Bearer '+randomUUID()},body:JSON.stringify({intent:'login'}),
  }))
  assert.equal(calls,1)
  assert.equal(response.status,502)
  assert.equal(response.headers.has('location'),false)
  assert.equal(response.headers.has('set-cookie'),false)
  assert.deepEqual(await response.json(),{error:'unavailable'})
})

test('local owner reads the same notebook and never reports an unauthenticated save as successful',async ()=>{
  for (const legacy of [true,false]) {
    const proof = randomUUID(), session = randomUUID(), hash = randomUUID()
    let expired = false
    const bridge = localOwnerLibrary('https://example.test/',async (url,{headers})=>{
      const route = new URL(url).pathname
      if (route==='/members/google') return Response.json({state:'admin',session:legacy?undefined:session})
      assert.ok(headers.Authorization==='Bearer '+(legacy?proof:session))
      if (route==='/members/logout') return new Response(null,{status:204})
      assert.equal(route,legacy?'/library/google':'/members/library')
      return expired && legacy ? Response.json({},{status:401}) : Response.json({revision:null,library:null})
    })
    await bridge.open(hash,proof,Date.now()+10*hour)
    assert.equal((await bridge.request({hash,method:'GET'})).status,200)
    expired=true
    assert.equal((await bridge.request({hash,method:'GET'})).body.offline,legacy || undefined)
    if (legacy) assert.equal((await bridge.request({hash,method:'PUT',input:{}})).status,503)
    await bridge.logout(hash)
    assert.equal((await bridge.request({hash,method:'GET'})).status,503)
  }
})
