import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { localLogin, publicSettings } from '../tools/local-login.mjs'

const sample = { region:'us-east-1', apiId:'example123', emailClient:'demoapp12345',
  googleClient:'123-example.apps.googleusercontent.com' }

test('the local server accepts only four non-secret fields', () => {
  assert.deepEqual(publicSettings(JSON.stringify(sample)),sample)
  for (const other of [{region:'a.example.org'}, {apiId:'foo/bar'}, {password:'bad'}, {key:'bad'},
    {emailClient:4}, {googleClient:[]}, {token:'bad'}, {client_secret:'bad'}, {region: 'us-east-1/'}]) {
    assert.throws(() => publicSettings(JSON.stringify({...sample,...other})))
  }
})

test('local browser navigation prefers localhost without moving offline data or OAuth responses', () => {
  const login = localLogin('.')
  function navigate(host, url, mode = 'navigate') {
    let destination
    const res = {
      writeHead(code, headers) {
        assert.equal(code,302)
        destination = headers.Location
        return this
      },
      end() {},
    }
    login({method:'GET',url,headers:{host,'sec-fetch-mode':mode}},res,() => { destination = 'next' })
    return destination
  }
  assert.equal(navigate('127.0.0.1:5173','/'),'http://localhost:5173/')
  for (const path of ['/?offline','/?code=fake&state=test','/?error=denied','/logo.svg']) {
    assert.equal(navigate('127.0.0.1:5173',path),'next')
  }
  assert.equal(navigate('localhost:5173','/'),'next')
  assert.equal(navigate('127.0.0.1:5173','/','cors'),'next')
})

test('only same-origin requests on the loopback interface receive local settings', t => {
  const root = mkdtempSync(join(tmpdir(),'vocanote-test-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const folder = join(root,'VocaNote-private','aws')
  mkdirSync(folder, {recursive:true})
  const handle = localLogin(join(root,'app'))
  const run = (changes={}, ip='127.0.0.1', method='GET') => {
    const req = { method, url:'/_local/login', socket:{remoteAddress:ip}, headers:{
      host:'localhost:5173','sec-fetch-site':'same-origin','x-vocanote-local':'1',...changes,
    }}
    const result = { headers:{}, setHeader(k,v){this.headers[k]=v}, writeHead(code){this.code=code;return this},
      end(payload){this.payload=payload} }
    handle(req,result,()=>assert.fail())
    return result
  }
  assert.equal(run().code,503)
  const localFile = join(folder,'VocaNote-connection.json')
  writeFileSync(localFile,JSON.stringify(sample))
  for (const blocked of [run({host:'example.org'}),run({origin:'https://example.org'}),
    run({'sec-fetch-site':'same-site'}),run({'x-vocanote-local':undefined}),run({},'192.168.1.5'),run({},'127.0.0.1','POST')]) {
    assert.equal(blocked.code,403)
    assert.equal(blocked.payload,undefined)
  }
  const ok = run()
  assert.equal(ok.code,200)
  assert.equal(ok.headers['Cache-Control'],'no-store')
  assert.deepEqual(JSON.parse(ok.payload),sample)
  writeFileSync(localFile,JSON.stringify({...sample, token:'private'}))
  assert.equal(run().code,503)
  assert.equal(run().payload,undefined)
})

test('no cloud setup outside the owner origin and local login pages', async t => {
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json(sample))
  for (const [index,url] of ['file:///VocaNote.html','http://localhost:4173/','https://example.org/',
    'http://localhost:5173/?offline','http://192.168.1.4:5173/','http://127.0.0.1:5173/other/',
    'https://preview.vocanote.pages.dev/', 'https://vocanote.pages.dev.example.org/',
    'https://vocanote.pages.dev/other/', 'http://vocanote.pages.dev/', 'https://vocanote.pages.dev:8443/'].entries()) {
    globalThis.location = new URL(url)
    const module = await import('../src/cloud/connection.ts?offline=' + index)
    assert.equal(module.canConnect,false)
    await assert.rejects(module.connection())
  }
  assert.equal(network.mock.calls.length,0)
  globalThis.location = new URL('http://localhost:5173/')
  const app = await import('../src/cloud/connection.ts?loopback')
  assert.equal(app.canConnect,true)
  const [one,two] = await Promise.all([app.connection(),app.connection()])
  assert.equal(one.endpoint,two.endpoint)
  assert.equal(network.mock.calls.length,1)
})

test('only the exact Pages site can load the published routing identifiers and only on demand', async t => {
  globalThis.location = new URL('https://vocanote.pages.dev/#history')
  const network = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/signin.json')
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers, undefined)
    return Response.json(sample)
  })
  const site = await import('../src/cloud/connection.ts?pages')
  assert.equal(site.canConnect, true)
  assert.equal(site.callback, 'https://vocanote.pages.dev/')
  assert.equal(network.mock.calls.length, 0)
  assert.equal((await site.connection()).googleClient, sample.googleClient)
  assert.equal(network.mock.calls.length, 1)
})
