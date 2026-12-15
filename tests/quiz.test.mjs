import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleLibrary } from '../src/sample.ts'
import { isCorrect, questionsFor } from '../src/quiz.ts'

const { words } = sampleLibrary()
const make = (term, meaning) => ({ ...words[0], id:crypto.randomUUID(), term, meaning })

for (const target of ['term','meaning']) {
  test('four distinct choices and one solution for ' + target + ', even in small notebooks', () => {
    const mode = { format:'choice', target }
    for (const pool of [[words[0]], words.slice(0,3), words]) {
      const questions = questionsFor(pool,pool,10,mode)
      assert.equal(questions.length, Math.min(10,pool.length))
      assert.equal(new Set(questions.map(q => q.word.id)).size,questions.length)
      for (const q of questions) {
        assert.ok(pool.includes(q.word))
        assert.equal(q.choices.length,4)
        assert.equal(new Set(q.choices).size,4)
        assert.deepEqual(q.choices.filter(x=>isCorrect(q,x)),[q.word[target]])
      }
    }
  })

  test('the answer choices use saved words when sufficient and retries respect the ' + target + ' direction', () => {
    const mode = { format:'choice', target }
    const pool = [make('winter','겨울'),make('spring','봄'),make('summer','여름'),make('autumn','가을')]
    const q = questionsFor(pool,pool,2,mode)[0]
    assert.deepEqual(new Set(q.choices),new Set(pool.map(w=>w[target])))
    const [again] = questionsFor([q.word],pool,1,mode)
    assert.equal(again.word.id,q.word.id)
    assert.ok(isCorrect(again,again.word[target]))
    assert.ok(!isCorrect(again,again.word[target==='term'?'meaning':'term']))
  })
}

test('typing a word handles capitals, extra spaces and apostrophes without accepting fragments', () => {
  const word = make("don't give up", '포기하지 마')
  const [q] = questionsFor([word],[word],10,{format:'typing',target:'term'})
  assert.deepEqual(q.choices,[])
  assert.ok(isCorrect(q,'  DON’T  give Up '))
  for (const text of ['','   ','give up','포기하지 마','dontgiveup']) assert.ok(!isCorrect(q,text))
})

test('typing one listed sense, an entire definition, or another saved sense is valid', () => {
  const word = make('light','가벼운, 옅은 / 연한')
  const [q] = questionsFor([word],[word,make('LIGHT','빛')],1,{format:'typing',target:'meaning'})
  assert.deepEqual(q.choices,[])
  for (const text of ['옅은','가벼운','연한','빛','가벼운,옅은/연한','  연한  ']) assert.ok(isCorrect(q,text))
  for (const text of ['','가벼','밝은','빛,오답']) assert.ok(!isCorrect(q,text))
})

test('a second valid answer never appears as a distractor in either direction', () => {
  const word = make('autumn','가을')
  const pool = [word,make('fall','가을'),make('AUTUMN','추계'),make('fall season','가을, 추계')]
  for (const target of ['term','meaning']) {
    const [q] = questionsFor([word],pool,1,{format:'choice',target})
    assert.ok(isCorrect(q,target==='term'?'fall':'추계'))
    assert.ok(!q.choices.includes(target==='term'?'fall season':'가을, 추계'))
    assert.equal(q.choices.length,4)
    assert.deepEqual(q.choices.filter(c=>isCorrect(q,c)),[word[target]])
  }
})

test('line breaks separate senses while commas in a parenthetical explanation stay together', () => {
  const word = make('charge','요금\n충전하다 (휴대폰, 배터리)')
  const [q] = questionsFor([word],[word],1,{format:'typing',target:'meaning'})
  assert.ok(isCorrect(q,'요금'))
  assert.ok(isCorrect(q,'충전하다 (휴대폰, 배터리)'))
  assert.ok(!isCorrect(q,'배터리)'))
})
