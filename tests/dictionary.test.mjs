import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clean, combine, examplesFor, findMatches, isEnglish, parseData, parseResponse } from '../src/dictionary/lookup.ts'
import { forgetLookups, hourlyLimit, lookupOnline } from '../src/dictionary/online.ts'
import { emptyLibrary, parseLibrary } from '../src/model.ts'
import { curated } from '../src/dictionary/curated.ts'

const data = parseData(readFileSync('public/dictionary.tsv', 'utf8'))
const online = { entries: [{
  partOfSpeech: 'noun', pronunciations: [{type: 'ipa', text: '/bæŋk/'}],
  senses: [{ definition: 'A financial institution.', subsenses: [
    { definition: 'A branch office.', examples: ['I went to the bank.'],
      translations: [{language: { code: 'ko' }, word: '은행'}, { language: { code: 'fr' }, word: 'banque' }],
      synonyms: ['lender', 'bank', 'lender', 'not/an/endpoint'], antonyms: ['borrower'] },
    { translations: [{ language: {code: 'ko'}, word: '은행' }, {language: {code: 'ko'}, word: '가'.repeat(251)}] },
  ] }],
}] }

test('the local dictionary works without a network or a populated notebook', () => {
  assert.ok(data.index.size >= 48000)
  assert.ok(data.sentences.length > 9000)
  for (const [term, [meaning, ipa]] of data.index) {
    assert.ok(isEnglish(term) && meaning.length <= 250 && /[가-힣]/.test(meaning), term)
    assert.ok(!ipa || ipa.length <= 120)
  }
  assert.ok(data.sentences.every(p => p.enAuthor && p.koAuthor && p.example && p.translation && +p.enId && +p.koId))
  assert.deepEqual(emptyLibrary().words, [])
  assert.equal(clean('  LoOk   Up '), 'look up')
  assert.equal(findMatches(data, 'app', 5)[0], 'app')
  assert.ok(findMatches(data, '사과', 5).includes('apple'))
  assert.equal(combine('apple', data).senses[0].meaning, '사과')
  assert.match(combine('run', data).senses[0].meaning, /달리다/)
  assert.equal(combine('appreciate', data).senses.length, 3)
  assert.ok(examplesFor(data, 'bank').every(p => /\bbank\b/i.test(p.example) && p.translation))
})

test('every curated sense can be added and backed up with its own translation', () => {
  const lib = emptyLibrary()
  for (const [term, entry] of curated) {
    for (const sense of entry.senses) {
      assert.ok(sense.example && sense.translation)
      lib.words.push({ term, phonetic: entry.phonetic, ...sense, bookId: lib.books[0].id,
        id: String(lib.words.length), known: false, starred: false, wrong: false })
    }
  }
  assert.deepEqual(parseLibrary(JSON.stringify(lib)), lib)
})

test('API parsing includes nested Korean senses and skips invalid and duplicate data', () => {
  const result = parseResponse(online, 'bank')
  assert.equal(result.senses.length, 1)
  assert.equal(result.senses[0].meaning, '은행')
  assert.equal(result.senses[0].example, 'I went to the bank.')
  assert.equal(result.phonetic, 'bæŋk')
  assert.equal(result.english.length, 2)
  const entry = combine('bank', data, result)
  assert.equal(entry.senses.length, 2)
  assert.deepEqual(result.synonyms, ['lender'])
  assert.deepEqual(result.antonyms, ['borrower'])
  assert.deepEqual(parseResponse({ entries: [null, {}] }, 'bad').senses, [])
})

function setup(t, response) {
  forgetLookups()
  const storage = new Map()
  globalThis.location = {protocol:'http:',search:''}
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {onLine: true}})
  Object.defineProperty(globalThis,'localStorage',{configurable:true, value:{
    getItem: k => storage.get(k) ?? null,
    setItem: (k,v) => storage.set(k,v),
  }})
  const calls = []
  t.mock.method(globalThis, 'fetch', (...args) => { calls.push(args); return response() })
  return { storage, calls }
}

test('only explicit English lookups go to the anonymous API and repeated requests share a result', async t => {
  const {calls} = setup(t, async () => Response.json(online))
  for (const term of ['사과','../test','alice@example.org','abc?x=y','']) await lookupOnline(term)
  location.search = '?offline'
  await lookupOnline('book')
  location.search = ''
  location.protocol = 'file:'
  await lookupOnline('book')
  location.protocol = 'http:'
  assert.equal(calls.length, 0)
  const [first, second] = await Promise.all([lookupOnline('bank'), lookupOnline('bank')])
  assert.equal(first.state, 'ok')
  assert.equal(first, second)
  await lookupOnline('bank')
  assert.equal(calls.length, 1)
  const [url, options] = calls[0]
  assert.equal(url, 'https://freedictionaryapi.com/api/v1/entries/en/bank?translations=true')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.referrerPolicy, 'no-referrer')
  assert.equal(options.redirect, 'error')
  assert.equal(options.headers, undefined)
})

test('429 persists across cache clears and blocks other words until the cooldown ends', async t => {
  const {calls, storage} = setup(t, async () => new Response(null,{status:429,headers:{'Retry-After':'7200'}}))
  t.mock.timers.enable({apis:['Date'], now: 1800000000000})
  assert.equal((await lookupOnline('bank')).state, 'limited')
  forgetLookups()
  t.mock.timers.tick(3600001)
  assert.equal((await lookupOnline('river')).state, 'limited')
  assert.equal(calls.length, 1)
  t.mock.timers.tick(3600001)
  await lookupOnline('cash')
  assert.equal(calls.length, 2)
  assert.ok(storage.size)
})

test('local hourly reserve, bad quota records and blocked storage never send requests', async t => {
  const {calls, storage} = setup(t, async () => new Response(null,{status:503}))
  await lookupOnline('one')
  const [key] = storage.keys()
  storage.set(key,JSON.stringify({times: Array(hourlyLimit-1).fill(Date.now()), until: 0}))
  const results = await Promise.all([lookupOnline('two'), lookupOnline('three')])
  assert.deepEqual(results.map(x=>x.state).sort(), ['limited', 'offline'])
  storage.set(key, 'broken')
  assert.equal((await lookupOnline('four')).state, 'blocked')
  localStorage.setItem = () => {throw Error()}
  storage.clear()
  assert.equal((await lookupOnline('five')).state, 'blocked')
  assert.equal(calls.length, 2)
})
