import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, CircleCheck, CircleX, Keyboard, ListChecks, RotateCcw } from 'lucide-react'
import { inGroup, type Library, type Word } from './model'
import { isCorrect, questionsFor, type Question, type QuizMode } from './quiz'
import { Modal, Speaker } from './ui'
import { Details } from './WordList'
import { BookOptions } from './OrganizeDialogs'

export type Session =
  | { mode: 'cards', words: Word[] }
  | { mode: 'quiz', items: Question[], config: QuizMode }

type Props = {
  session: Session, pool: Word[], onAnswer: (word: Word, correct: boolean) => void, onClose: () => void,
}

function Progress({ index, total }: { index: number, total: number }) {
  return <div className="study-progress">
    <div className="track"><div style={{ width: (index + 1) / total * 100 + '%' }} /></div>
    <span>{index + 1} / {total}</span>
  </div>
}

function Term({ word }: { word: Word }) {
  return <>
    <h3 lang="en">{word.term}<Speaker key={word.id} text={word.term} /></h3>
    {word.phonetic && <span className="phonetic">[{word.phonetic}]</span>}
  </>
}

function Cards({ words, onReview, onClose }: {
  words: Word[], onReview: (word: Word) => void, onClose: () => void,
}) {
  const [index, setIndex] = useState(0)
  const [reveal, setReveal] = useState(false)
  const word = words[index]
  const next = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    next.current?.closest('dialog')?.scrollTo(0, 0)
  }, [index])
  useEffect(() => {
    function advance(event: KeyboardEvent) {
      if (event.key === 'ArrowRight' && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey) {
        next.current?.click()
      }
    }
    document.addEventListener('keydown', advance)
    return () => document.removeEventListener('keydown', advance)
  }, [])
  return <Modal title="카드 학습" onClose={onClose} className="study">
    {!word ? <div className="results">
      <img src="./duck.webp" alt="" width="152" />
      <h3>모든 카드를 봤어요!</h3>
      <p>단어 <b>{words.length}개</b>를 복습했어요.</p>
      <button className="btn primary full" onClick={onClose}>학습 마치기</button>
    </div> : <>
      <Progress index={index} total={words.length} />
      <div className="flash review-card" aria-live="polite">
        <Term word={word} />
        {reveal ? <div className="flash-back"><Details word={word} audio /></div>
          : <button className="show-meaning" onClick={() => setReveal(true)}>뜻 확인하기</button>}
      </div>
      <button className="btn primary card-next" ref={next} aria-label={index + 1 === words.length ? '카드 학습 완료' : '다음 카드'}
        onClick={() => {
          window.speechSynthesis?.cancel()
          onReview(word)
          setIndex(index + 1)
          setReveal(false)
        }}><ChevronRight size={28} /></button>
    </>}
  </Modal>
}

function QuizQuestion({ question, config, last, onAnswer, onNext }: {
  question: Question, config: QuizMode, last: boolean, onAnswer: (correct: boolean) => void, onNext: () => void,
}) {
  const [draft, setDraft] = useState('')
  const [submitted, setSubmitted] = useState('')
  const { word, choices } = question
  const typing = config.format === 'typing'
  const english = config.target === 'term'
  const answer = word[config.target]
  const correct = isCorrect(question, submitted)
  const next = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const prompt = useRef<HTMLDivElement>(null)
  useEffect(() => {
    prompt.current?.closest('dialog')?.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    if (!window.matchMedia('(pointer:fine)').matches) return
    if (submitted) next.current?.focus()
    else input.current?.focus()
  }, [submitted])
  function submit(value: string) {
    if (submitted || !value.trim()) return
    setSubmitted(value.trim())
    onAnswer(isCorrect(question, value))
  }
  return <>
    <div className="flash" ref={prompt}>
      <p>{english ? '뜻에 맞는 영단어를' : typing ? '저장된 뜻 중 하나를' : '영단어의 뜻을'} {typing ? '입력하세요.' : '골라 보세요.'}</p>
      {english ? <h3 className="meaning-clue">{word.meaning}</h3> : <Term word={word} />}
      {submitted && <div className="flash-back">
        {english && <strong lang="en">{word.term}<Speaker text={word.term} /></strong>}
        <Details word={word} audio />
      </div>}
    </div>
    {typing ? !submitted ? <form className="write-answer" onSubmit={event => { event.preventDefault(); submit(draft) }}>
      <input type="text" ref={input} data-initial-focus="true" value={draft} aria-label={english ? '영단어 입력' : '뜻 입력'}
        lang={english ? 'en' : 'ko'} autoCorrect="off" autoCapitalize="none" autoComplete="off" spellCheck={false}
        enterKeyHint="done" onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
        }} />
      <button className="btn primary full" disabled={!draft.trim()}>정답 확인</button>
    </form> : <div className={'written-answer ' + (correct ? 'correct' : 'incorrect')}>
      {correct ? <CircleCheck size={20} /> : <CircleX size={20} />}<span>{submitted}</span>
    </div> : <div className="answers">
      {choices.map((choice, i) => {
        const state = !submitted ? '' : choice === answer ? 'correct' : submitted === choice.trim() ? 'incorrect' : ''
        return <button key={choice} className={state} disabled={!!submitted} onClick={() => submit(choice)}>
          <span>{i + 1}</span>{choice}
          {state === 'correct' && <CircleCheck size={20} />}{state === 'incorrect' && <CircleX size={20} />}
        </button>
      })}
    </div>}
    {submitted && <div className="quiz-feedback">
      <b role="status" className={correct ? '' : 'red'}>{correct ? '정답이에요!' : '오답 노트에 저장했어요.'}</b>
      <button ref={next} className="btn primary" onClick={onNext}>{last ? '결과 보기' : '다음 문제'}<ArrowRight size={17} /></button>
    </div>}
  </>
}

export function Study({ session, pool, onAnswer, onClose }: Props) {
  const [items, setItems] = useState(session.mode === 'quiz' ? session.items : [])
  const [index, setIndex] = useState(0)
  const [missed, setMissed] = useState<Word[]>([])
  if (session.mode === 'cards') {
    return <Cards words={session.words} onReview={word => onAnswer(word, word.known)} onClose={onClose} />
  }
  const { config } = session
  const item = items[index]
  function retry() {
    setItems(questionsFor(missed, pool, missed.length, config))
    setMissed([])
    setIndex(0)
  }
  return <Modal title={config.format === 'typing' ? '주관식 퀴즈' : '객관식 퀴즈'} onClose={onClose} className="study">
    {!item ? <div className="results">
      <img src="./duck.webp" alt="" width="172" />
      <h3>{missed.length ? '조금 더 복습해 볼까요?' : '모두 해냈어요!'}</h3>
      <p>{items.length}개 중 <b>{items.length - missed.length}개</b> 정답</p>
      {missed.length > 0 && <><div className="missed">{missed.map(w => <div key={w.id}><b>{w.term}</b><span>{w.meaning}</span></div>)}</div>
        <button className="btn primary full" onClick={retry}><RotateCcw size={17} />틀린 문제 다시 풀기</button></>}
      <button className={'btn full ' + (missed.length ? '' : 'primary')} onClick={onClose}>학습 마치기</button>
    </div> : <>
      <Progress index={index} total={items.length} />
      <QuizQuestion key={index} question={item} config={config} last={index + 1 === items.length}
        onAnswer={success => {
          if (!success) setMissed(prev => [...prev, item.word])
          onAnswer(item.word, success)
        }}
        onNext={() => { window.speechSynthesis?.cancel(); setIndex(index + 1) }} />
    </>}
  </Modal>
}

const modes: QuizMode[] = [
  { format: 'typing', target: 'term' },
  { format: 'typing', target: 'meaning' },
  { format: 'choice', target: 'term' },
  { format: 'choice', target: 'meaning' },
]

export function QuizOptions({ lib, group, current, onStart, onClose }: {
  lib: Library, group: string, current?: Word[],
  onStart: (words: Word[], limit: number, mode: QuizMode) => void, onClose: () => void,
}) {
  const [selection, setSelection] = useState(current ? '' : group)
  const [size, setSize] = useState('10')
  const [unknown, setUnknown] = useState(false)
  const [mode, setMode] = useState(modes[3])
  const words = !selection && current ? current : lib.words.filter(w => inGroup(w, selection))
  const available = unknown ? words.filter(w => !w.known) : words
  const count = size === 'all' ? available.length : Math.min(Number(size), available.length)
  return <Modal title="퀴즈 만들기" onClose={onClose} className="quiz-options">
    <form onSubmit={e => { e.preventDefault(); if (count) onStart(available, count, mode) }}>
      <fieldset>
        <legend>문제 유형</legend>
        <div className="quiz-modes">
          {modes.map(option => {
            const typing = option.format === 'typing'
            const english = option.target === 'term'
            const format = typing ? '주관식' : '객관식'
            return <label key={option.format + option.target}>
              <input type="radio" name="mode" checked={mode === option} onChange={() => setMode(option)}
                aria-label={format + (english ? ' 뜻 보고 영단어 맞히기' : ' 영단어 보고 뜻 맞히기')} />
              <span>{typing ? <Keyboard size={17} /> : <ListChecks size={17} />}{format}
                {mode === option && <Check size={17} strokeWidth={2.7} />}</span>
              <strong>{english ? '뜻' : '영단어'}<ArrowRight size={15} />{english ? '영단어' : '뜻'}</strong>
            </label>
          })}
        </div>
      </fieldset>
      <div className="form-pair">
        <label>출제 범위<select value={selection} onChange={e => setSelection(e.target.value)}>
          {current && <option value="">현재 목록</option>}
          <option value="all">전체 단어</option><option value="stars">즐겨찾기</option><option value="wrong">오답 노트</option>
          <BookOptions lib={lib} />
        </select></label>
        <label>문제 수<select value={size} onChange={e => setSize(e.target.value)}>
          {[5, 10, 20, 30].map(n => <option key={n} value={n}>{n}문제</option>)}<option value="all">전체</option>
        </select></label>
      </div>
      <label className="checkbox"><input type="checkbox" checked={unknown} onChange={e => setUnknown(e.target.checked)} />미암기 단어만 출제</label>
      <p className="hint">{!count ? '이 범위에 출제할 단어가 없어요.' : mode.format === 'typing' && mode.target === 'meaning'
        ? '저장한 뜻이 여러 개라면 하나만 입력해도 돼요.' : '틀린 단어는 오답 노트에 모아 둘게요.'}</p>
      <button className="btn primary full" disabled={!count}>퀴즈 시작하기 ({count}문제)</button>
    </form>
  </Modal>
}
