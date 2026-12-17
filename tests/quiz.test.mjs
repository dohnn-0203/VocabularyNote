import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleLibrary } from '../src/sample.ts'
import { answerError, isCorrect, questionsFor, quizCount, quizRange, reviseGrade, withAnswers } from '../src/quiz.ts'
import { parseLibrary, record } from '../src/model.ts'

const { words } = sampleLibrary()
const make = (term, meaning) => ({ ...words[0], id:crypto.randomUUID(), term, meaning })

test('book selection, current list, stars and wrong answers use unique ids in library order', () => {
  const a = { ...make('sea','바다'), bookId:'a', known:true, starred:true, wrong:false }
  const b = { ...make('sun','해'), bookId:'b', known:false, starred:false, wrong:true }
  const c = { ...make('sky','하늘'), bookId:'c', known:false, starred:false, wrong:false }
  const pool = [a,b,c]
  const selected = new Set(['b','a','b'])
  assert.deepEqual(quizRange(pool,'books',selected),[a,b])
  assert.deepEqual(quizRange(pool,'books',selected,undefined,true),[b])
  assert.deepEqual(quizRange(pool,'current',selected,[c,a,c]),[a,c])
  assert.deepEqual(quizRange(pool,'stars',selected),[a])
  assert.deepEqual(quizRange(pool,'wrong',selected),[b])
  assert.deepEqual(quizRange(pool,'books',new Set()),[])
  assert.deepEqual(quizRange(pool,'all',selected),pool)
})

test('custom count must fit the current range, presets are capped', () => {
  for (const value of ['','0','-1','1.5',' 2','1e1','11','abc']) assert.equal(quizCount('custom',value,10),0)
  assert.equal(quizCount('custom','1',0),0)
  assert.equal(quizCount('custom','10',10),10)
  assert.equal(quizCount('custom','1',10),1)
  assert.equal(quizCount('all','',30),30)
  assert.equal(quizCount('10','',3),3)
})

test('all four modes take oldest first before limiting and only retry missed ids with fresh answers', () => {
  const first = make('first','첫째'), second = make('second','둘째'), last = make('last','마지막')
  const pool = [last,second,first]
  for (const format of ['choice','typing']) for (const target of ['term','meaning']) {
    const config = { format,target,order:'oldest' }
    const quiz = questionsFor([second,first,last,first],pool,2,config)
    assert.deepEqual(quiz.map(q=>q.word),[first,second])
    const value = target === 'term' ? 'next' : '두 번째'
    const changed = withAnswers(second,target,[value])
    const retry = questionsFor([second],[last,changed,first],1,config)
    assert.deepEqual(retry.map(q=>q.word),[changed])
    assert.ok(isCorrect(retry[0],value))
    assert.deepEqual(questionsFor([],pool,0,config),[])
    assert.deepEqual(pool,[last,second,first])
  }
})

test('spacing around apostrophes and hyphens is flexible while English word boundaries remain meaningful', () => {
  const word = make("don't give up",'포기하지 마')
  const ask = w => questionsFor([w],[w],1,{format:'typing',target:'term'})[0]
  assert.ok(isCorrect(ask(word)," DON ’ T  give   up "))
  assert.ok(!isCorrect(ask(word),"don't giveup"))
  assert.ok(isCorrect(ask(make('well-known','유명한')),'well - known'))
})

test('saved answers survive backup, edits and deletion independently of original definitions', () => {
  const lib = sampleLibrary()
  const word = { ...lib.words[0], originalMeaning:'기존 뜻' }
  const term = withAnswers(word,'term',[' chance '])
  const both = withAnswers(term,'meaning',['우연한 행운'])
  const [saved] = parseLibrary(JSON.stringify({...lib,words:[both]})).words
  const check = (w,target,value) => isCorrect(questionsFor([w],[w],1,{format:'typing',target})[0],value)
  assert.ok(check(saved,'term','CHANCE'))
  assert.ok(check(saved,'meaning','우연 한행운'))
  assert.ok(!check(saved,'meaning','우연한 행운, 오답'))
  const edit = withAnswers(saved,'meaning',['다른 답'])
  assert.ok(!check(edit,'meaning','우연한 행운'))
  assert.ok(check(edit,'meaning','다른답'))
  const remove = withAnswers(edit,'meaning',[])
  assert.ok(!check(remove,'meaning','다른답'))
  assert.ok(check(remove,'meaning','기존뜻'))
  assert.ok(check(remove,'meaning',word.meaning))
  assert.ok(check(remove,'term','chance'))
  assert.equal(withAnswers(remove,'term',[]).quizAnswers,undefined)
  assert.equal(word.quizAnswers,undefined)
})

test('backup reader accepts legacy records and rejects malformed answer fields', () => {
  const lib = sampleLibrary()
  assert.deepEqual(parseLibrary(JSON.stringify(lib)),lib)
  for (const quizAnswers of [null,[],{term:'a'},{meaning:[0]},{term:[' ']},{term:['a'.repeat(101)]},
    {meaning:['a'.repeat(251)]},{other:[]}]) {
    assert.throws(()=>parseLibrary(JSON.stringify({...lib,words:[{...words[0],quizAnswers}]})))
  }
  assert.ok(answerError(['두 번째','두번째'],'meaning'))
  assert.ok(answerError(['Example','example'],'term'))
  assert.ok(answerError(['  '],'term'))
  assert.equal(answerError(['새로운 답'],'meaning'),'')
})

test('adding and removing an accepted answer regrades one submission on its original day', () => {
  const lib = {...sampleLibrary(),days:{}}
  const w = lib.words[0], day = '2026-12-16'
  const previous = record(lib,w.id,true,'quiz',day)
  const missed = record(previous,w.id,false,'quiz',day)
  const fixed = reviseGrade(missed,withAnswers(w,'meaning',['추가']),day,false,true)
  assert.deepEqual(fixed.days[day],{studied:[w.id],answers:2,correct:2})
  assert.ok(fixed.words[0].known && !fixed.words[0].wrong)
  const undone = reviseGrade(fixed,w,day,true,false)
  assert.deepEqual(undone.days,missed.days)
  assert.ok(undone.words[0].wrong && !undone.words[0].known)
  assert.deepEqual(reviseGrade(undone,w,day,false,false).days,missed.days)
})

test('a second copy cannot reintroduce an ambiguous distractor through a different meaning', () => {
  const word = make('endure','견디다')
  const pool = [word,make('bear','곰'),make('stand','서다'),make('stand','견디다, 참다')]
  const [q] = questionsFor([word],pool,1,{format:'choice',target:'term'})
  assert.equal(q.choices.length,4)
  assert.ok(!q.choices.includes('bear') && !q.choices.includes('stand'))
})

test('a custom solution is excluded from distractors in either direction, even from a different book', () => {
  const word = { ...make('autumn','가을'), quizAnswers:{term:['fall'],meaning:['가을철']} }
  const pool = [word,{...make('fall','떨어지다'),bookId:'b'},{...make('season','가을 철'),bookId:'c'}]
  for (const target of ['term','meaning']) {
    const [q] = questionsFor([word],pool,1,{format:'choice',target})
    assert.equal(q.choices.length,4)
    assert.deepEqual(q.choices.filter(x=>isCorrect(q,x)),[word[target]])
    assert.ok(!q.choices.includes(target === 'term' ? 'fall' : '가을 철'))
  }
})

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
