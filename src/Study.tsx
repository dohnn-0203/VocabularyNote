import { useState } from 'react'
import { ArrowRight, Check, CircleCheck, CircleX, RotateCcw } from 'lucide-react'
import { inGroup, questionsFor } from './model'
import type { Library, Question, Word } from './model'
import { Modal, Speaker } from './ui'
import { Example, Meaning } from './WordList'

export type Session = { mode: 'quiz' | 'cards', items: Question[] }
type Props = {
  session: Session, pool: Word[], onAnswer: (word: Word, correct: boolean) => void, onClose: () => void,
}

export function Study({ session, pool, onAnswer, onClose }: Props) {
  const [items, setItems] = useState(session.items)
  const [index, setIndex] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [picked, setPicked] = useState('')
  const [missed, setMissed] = useState<Word[]>([])
  const quiz = session.mode === 'quiz'
  const item = items[index]
  const done = index === items.length
  const self = !quiz || item?.choices.length === 1
  function next() {
    setIndex(index + 1); setReveal(false); setPicked('')
  }
  function answer(success: boolean, choice?: string) {
    if (picked) return
    if (!success) setMissed([...missed, item.word])
    onAnswer(item.word, success)
    if (choice) { setPicked(choice); setReveal(true) }
    else next()
  }
  function retry() {
    setItems(quiz ? questionsFor(missed, pool, missed.length) : missed.map(word => ({ word, choices: [] })))
    setMissed([]); setIndex(0)
  }
  const correct = items.length - missed.length
  return <Modal title={quiz ? '단어 퀴즈' : '카드 학습'} onClose={onClose} className="study">
    {done ? <div className="results">
      <img src="./duck.webp" alt="" width="172" />
      <h3>{missed.length ? '조금 더 복습해 볼까요?' : '모두 해냈어요!'}</h3>
      <p>{items.length}개 중 <b>{correct}개</b> {quiz ? '정답' : '암기 완료'}</p>
      {missed.length > 0 && <><div className="missed">{missed.map(w => <div key={w.id}><b>{w.term}</b><span>{w.meaning}</span></div>)}</div>
        <button className="btn primary full" onClick={retry}><RotateCcw size={17} />{quiz ? '틀린 문제 다시 풀기' : '다시 학습하기'}</button></>}
      <button className={'btn full ' + (missed.length ? '' : 'primary')} onClick={onClose}>학습 마치기</button>
    </div> : <>
      <div className="study-progress"><div className="track"><div style={{ width: (index + Number(!!picked)) / items.length * 100 + '%' }} /></div>
        <span>{index + 1} / {items.length}</span></div>
      <div className="flash">
        <p>{self ? '단어의 뜻을 떠올려 보세요.' : '단어에 맞는 뜻을 골라 보세요.'}</p>
        <h3 lang="en">{item.word.term}<Speaker text={item.word.term} /></h3>
        {item.word.phonetic && <span className="phonetic">[{item.word.phonetic}]</span>}
        {reveal && <div className="flash-back">
          {self && <Meaning word={item.word} />}
          {item.word.example && <Example word={item.word} />}
          {item.word.translation && <small>{item.word.translation}</small>}
        </div>}
      </div>
      {self ? reveal ? <div className="actions">
        <button className="btn" onClick={() => answer(false)}><RotateCcw size={17} />{quiz ? '틀렸어요' : '다시 볼게요'}</button>
        <button className="btn primary" onClick={() => answer(true)}><Check size={18} />{quiz ? '맞혔어요' : '외웠어요'}</button>
      </div> : <button className="btn primary full" onClick={() => setReveal(true)}>뜻 확인하기</button>
        : <>
          <div className="answers">{item.choices.map((choice, i) => {
            const state = !picked ? '' : choice === item.word.meaning ? 'correct' : picked === choice ? 'incorrect' : ''
            return <button key={choice} className={state} disabled={!!picked} onClick={() => answer(choice === item.word.meaning, choice)}>
              <span>{i + 1}</span>{choice}{state === 'correct' && <CircleCheck size={20} />}{state === 'incorrect' && <CircleX size={20} />}</button>
          })}</div>
          {picked && <div className="quiz-feedback" role="status">
            {picked === item.word.meaning ? <b>정답이에요!</b> : <b className="red">오답 노트에 저장했어요.</b>}
            <button className="btn primary" onClick={next}>{index + 1 === items.length ? '결과 보기' : '다음 문제'}<ArrowRight size={17} /></button>
          </div>}
        </>}
    </>}
  </Modal>
}

export function QuizOptions({ lib, group, onStart, onClose }: {
  lib: Library, group: string, onStart: (words: Word[], limit: number) => void, onClose: () => void,
}) {
  const [selection, setSelection] = useState(group)
  const [size, setSize] = useState(10)
  const [unknown, setUnknown] = useState(false)
  const available = lib.words.filter(w => inGroup(w, selection) && (!unknown || !w.known))
  return <Modal title="퀴즈 만들기" onClose={onClose} className="compact">
    <form onSubmit={e => { e.preventDefault(); onStart(available, size) }}>
      <label>출제 범위<select value={selection} onChange={e => setSelection(e.target.value)}>
        <option value="all">전체 단어</option><option value="stars">즐겨찾기</option><option value="wrong">오답 노트</option>
        {lib.books.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select></label>
      <label>문제 수<select value={size} onChange={e => setSize(Number(e.target.value))}>
        {[5, 10, 20, 30].map(n => <option key={n} value={n}>{n}문제</option>)}<option value={lib.words.length + 1}>전체</option>
      </select></label>
      <label className="checkbox"><input type="checkbox" checked={unknown} onChange={e => setUnknown(e.target.checked)} />미암기 단어만 출제</label>
      <p className="hint">{available.length ? '맞힌 단어는 암기 완료로 표시하고 틀린 단어는 오답 노트에 모아 둘게요.' : '이 범위에 출제할 단어가 없어요.'}</p>
      <button className="btn primary full" disabled={!available.length}>퀴즈 시작하기 ({Math.min(size, available.length)}문제)</button>
    </form>
  </Modal>
}
