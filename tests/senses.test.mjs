import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyLibrary, parseLibrary, record, selectWords, sensesOf } from '../src/model.ts'
import { combine, lookupFor, parseResponse } from '../src/dictionary/lookup.ts'
import { enrichWord, mergeSenses, parseSupplement, withSenses } from '../src/senses.ts'
import { isCorrect, questionsFor } from '../src/quiz.ts'

const legacy = {
  id:'a', bookId:'b', term:'train', phonetic:'', part:'기타', meaning:'기차, 훈련하다, 열차',
  example:'', translation:'', known:true, starred:true, wrong:false,
}
const entry = combine('train')

test('flat and enriched v1 backups keep one identity, history, flags and all meanings', () => {
  const lib = record({ ...emptyLibrary(), books:[{id:'b',name:'test',color:0}], words:[legacy] }, 'a', false, 'quiz')
  const old = parseLibrary(JSON.stringify(lib))
  const saved = enrichWord(old.words[0], entry)
  assert.equal(sensesOf(legacy).length, 1)
  assert.deepEqual(sensesOf(saved).map(s => s.part), ['명사','동사'])
  assert.ok(saved.senses.every(s => s.translation && s.example))
  assert.equal(enrichWord(saved, entry), saved)
  assert.deepEqual(old, lib)
  const read = parseLibrary(JSON.stringify({ ...old, words:[saved] }))
  assert.deepEqual(read.days, old.days)
  for (const k of ['id','bookId','term','starred','known','wrong']) assert.equal(read.words[0][k], old.words[0][k])
  assert.equal(record(read, 'a', true, 'cards').words.length, 1)
  assert.equal(selectWords(read.words, 'all', '훈련시키다').length, 1)
})

test('an unrelated explanation or example survives repeated dictionary merges', () => {
  const custom = { ...legacy, part:'명사', meaning:'기차', example:'I saw the train.', translation:'나는 기차를 봤다.' }
  const saved = enrichWord(custom, entry)
  assert.deepEqual(sensesOf(saved)[0], sensesOf(custom)[0])
  assert.equal(enrichWord(saved, entry), saved)
  const draft = enrichWord({...legacy,meaning:'기차, 옷자락'}, entry)
  assert.ok(draft.meaning.includes('옷자락'))
  assert.equal(enrichWord(draft, entry),draft)
})

test('same gloss in distinct parts survives dictionary parsing, display and adding', () => {
  const row = partOfSpeech => ({partOfSpeech, senses:[{translations:[{language:{code:'ko'},word:'기본'}]}]})
  const extra = parseResponse({entries:[row('noun'),row('noun'),row('adjective')]}, 'fixture')
  const {senses} = combine('fixture', undefined, extra)
  assert.deepEqual(senses.map(s=>s.part),['명사','형용사'])
  assert.equal(mergeSenses(senses,senses).length,2)
})

test('all parts count in typing and choice, but not fragments or mixed wrong answers', () => {
  const word = enrichWord(legacy, entry)
  const other = {...legacy,id:'c',term:'coach',meaning:'훈련시키다'}
  for (const target of ['term','meaning']) {
    const [q] = questionsFor([word],[word, other],1,{target,format:'choice'})
    assert.equal(q.choices.length,4)
    assert.deepEqual(q.choices.filter(x=>isCorrect(q,x)),[word[target]])
    assert.ok(!q.choices.includes(other[target]))
  }
  const [q] = questionsFor([word],[word],1,{target:'meaning',format:'typing'})
  for (const text of ['훈련시키다','열차','기차','훈련하다','훈련 시키다, 열차','기차, 훈련하다, 열차']) assert.ok(isCorrect(q,text))
  for (const text of ['열','훈련','기차, 버스','',',']) assert.ok(!isCorrect(q,text))
})

test('a long secondary meaning is searchable and gradable beyond the v1 preview', () => {
  const other = {...entry.senses[1], meaning:'운동을 하다, ' + '가'.repeat(240)}
  const word = withSenses(legacy,[entry.senses[0],other])
  assert.ok(word.meaning.length <= 250)
  assert.equal(selectWords([word],'all','운동').length,1)
  const [q] = questionsFor([word],[word],1,{format:'typing',target:'meaning'})
  assert.ok(isCorrect(q,'운동을하다'))
})

test('reviewed entries retain original answers and stay isolated to their own account', () => {
  const original = { ...legacy, term:'fixture', meaning:'원문, 기존 뜻' }
  const saved = enrichWord(original, entry, true)
  assert.equal(saved.originalMeaning, original.meaning)
  assert.equal(enrichWord(saved, entry, true), saved)
  assert.deepEqual(lookupFor(original.term, [saved]).senses, entry.senses)
  assert.deepEqual(lookupFor(original.term, []).senses, [])
  const [q] = questionsFor([saved],[saved],1,{format:'typing',target:'meaning'})
  for (const value of ['기존 뜻','원문, 열차','훈련하다','열차,기존뜻']) assert.ok(isCorrect(q,value))
  assert.ok(!isCorrect(q,'기존 뜻,틀린 뜻'))
})

test('saving one more part for an established gloss cannot remove the original part', () => {
  const word = {...legacy, part:'명사',meaning:'같은 뜻'}
  const more = {phonetic:'',senses:[{...sensesOf(word)[0],part:'동사'}]}
  assert.deepEqual(sensesOf(enrichWord(word,more)).map(s=>s.part),['명사','동사'])
})

test('invalid nested rows are rejected before replacing a notebook', () => {
  for (const senses of [null, [], [[]], [{ ...entry.senses[0], meaning:'' }], [{ ...entry.senses[0], example:42 }],
    [{ ...entry.senses[0], translation:'x'.repeat(401) }], [{ ...entry.senses[0], part:'abc' }]]) {
    const lib = { ...emptyLibrary(), books:[{id:'b',name:'test',color:0}], words:[{ ...legacy, senses }] }
    assert.throws(()=>parseLibrary(JSON.stringify(lib)))
  }
})

test('local TSV only supplies vocabulary fields and groups repeated headwords', () => {
  const result = parseSupplement('Train\ttr\t명사\t열차\ntrain\t\t동사\t훈련하다\tWe train.\t우리는 훈련한다.')
  assert.equal(result.size,1)
  assert.equal(result.get('train').senses.length,2)
  for (const bad of ['bad','abc\t\t다른품사\t비어있음','abc\t\t명사\t뜻\t예\t예\ttrue']) {
    assert.throws(()=>parseSupplement(bad))
  }
})
