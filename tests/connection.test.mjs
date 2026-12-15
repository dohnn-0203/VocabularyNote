import assert from 'node:assert/strict'
import test from 'node:test'

test('private setup stays on this device, rejects extra fields and cannot supply arbitrary hosts', async () => {
  let record
  globalThis.location = { origin: 'https://dohnn-0203.github.io', pathname: '/VocabularyNote/' }
  globalThis.localStorage = {
    getItem: () => record, setItem: (_, value) => { record = value }, removeItem: () => { record = undefined },
  }
  const app = await import('../src/cloud/connection.ts')
  const source = { region:'us-east-1',apiId:'example123',emailClient:'demoapp12345',googleClient:'123-example.apps.googleusercontent.com' }
  assert.equal(app.configured(), false)
  assert.throws(() => app.connection())
  for (const extra of [{ region:'a.example.org' },{ apiId:'foo/bar' },{ password:'bad' },{ key:'bad' },{ emailClient:4 },{ googleClient:[] }]) {
    assert.throws(() => app.configureDevice(JSON.stringify({...source,...extra})))
    assert.equal(record, undefined)
  }
  app.configureDevice(JSON.stringify(source))
  assert.deepEqual(JSON.parse(record),source)
  const reload = await import('../src/cloud/connection.ts?reload')
  assert.equal(reload.configured(), true)
  assert.ok(reload.connection().endpoint.startsWith('https://' + source.apiId + '.execute-api.'))
  reload.forgetDevice()
  assert.equal(record, undefined)
  assert.throws(() => reload.connection())
  globalThis.location.pathname='/'
  const outside = await import('../src/cloud/connection.ts?outside')
  assert.throws(() => outside.configureDevice(JSON.stringify(source)))
})
