import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, CircleCheck, CircleX, Keyboard, ListChecks, RotateCcw } from 'lucide-react'
import { localDate, type Library, type Word } from './model'
import { isCorrect, questionsFor, quizCount, quizRange, type Question, type QuizMode } from './quiz'
import { BookIcon, Modal, Speaker } from './ui'
import { Details } from './WordList'
import { sections, progressByBook } from './organize'
import { ReviewAnswers } from './QuizAnswers'

export type Session =
  | { mode: 'cards', words: Word[] }
  | { mode: 'quiz', items: Question[], config: QuizMode }

type Props = {
  session: Session, pool: Word[], onAnswer: (word: Word, correct: boolean, day?: string) => void, onClose: () => void,
  onRevise: (word: Word, day: string, before: boolean, after: boolean) => void,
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

function QuizQuestion({ question, config, last, onAnswer, onEdit, onNext }: {
  question: Question, config: QuizMode, last: boolean, onAnswer: Props['onAnswer'], onNext: (correct: boolean) => void,
  onEdit: (word: Word, day: string, submitted: string, before: boolean) => void,
}) {
  const [draft, setDraft] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [day, setDay] = useState('')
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
    if (submitted) next.current?.focus({ preventScroll: true })
    else input.current?.focus()
  }, [submitted])
  function submit(value: string) {
    if (submitted || !value.trim()) return
    const date = localDate()
    setSubmitted(value.trim())
    setDay(date)
    onAnswer(word, isCorrect(question, value), date)
  }
  return <>
    <div className="flash" ref={prompt}>
      <p>{english ? '뜻에 맞는 영단어를' : typing ? '저장된 뜻 중 하나를' : '영단어의 뜻을'} {typing ? '입력하세요.' : '골라 보세요.'}</p>
      {english ? <h3 className="meaning-clue">{word.meaning}</h3> : <Term word={word} />}
      {submitted && <div className="flash-back">
        {english && <Term word={word} />}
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
    {submitted && typing && <ReviewAnswers word={word} target={config.target} submitted={submitted}
      correct={correct} save={edited => onEdit(edited, day, submitted, correct)} />}
    {submitted && <div className="quiz-feedback">
      <b role="status" className={correct ? '' : 'red'}>{correct ? '정답이에요!' : '오답 노트에 저장했어요.'}</b>
      <button ref={next} className="btn primary" onClick={() => onNext(correct)}>{last ? '결과 보기' : '다음 문제'}<ArrowRight size={17} /></button>
    </div>}
  </>
}

export function Study({ session, pool, onAnswer, onRevise, onClose }: Props) {
  const [items, setItems] = useState(session.mode === 'quiz' ? session.items : [])
  const [index, setIndex] = useState(0)
  const [missed, setMissed] = useState<Word[]>([])
  if (session.mode === 'cards') {
    return <Cards words={session.words} onReview={word => onAnswer(word, word.known)} onClose={onClose} />
  }
  const { config } = session
  const item = items[index]
  function editAnswer(word: Word, day: string, submitted: string, before: boolean) {
    const updated = pool.map(w => w.id === word.id ? word : w)
    const [revised] = questionsFor([word], updated, 1, config)
    if (!revised) return
    onRevise(word, day, before, isCorrect(revised, submitted))
    // Equal prompts share a solution set. Refresh it without reshuffling the round.
    setItems(items.map(q => q === item ? revised : q.accepted === item.accepted
      ? { ...q, accepted: revised.accepted } : q))
  }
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
        onAnswer={onAnswer} onEdit={editAnswer}
        onNext={correct => {
          if (!correct) setMissed(prev => [...prev, item.word])
          window.speechSynthesis?.cancel()
          setIndex(index + 1)
        }} />
    </>}
  </Modal>
}

const modes: QuizMode[] = [
  { format: 'typing', target: 'term' },
  { format: 'typing', target: 'meaning' },
  { format: 'choice', target: 'term' },
  { format: 'choice', target: 'meaning' },
]

function QuizBooks({ lib, selected, change }: {
  lib: Library, selected: Set<string>, change: (ids: Set<string>) => void,
}) {
  const counts = progressByBook(lib.words)
  function toggle(ids: string[], checked: boolean) {
    const next = new Set(selected)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    change(next)
  }
  return <fieldset>
    <legend>단어장 {selected.size}권 선택</legend>
    <div className="quiz-books">{sections(lib).map(({ folder, books }) => {
      if (!books.length) return null
      const ids = books.map(b => b.id)
      const count = ids.filter(id => selected.has(id)).length
      return <div key={folder?.id ?? ''}>
        {folder && <label className="checkbox quiz-folder">
          <input type="checkbox" checked={count === ids.length}
            ref={el => { if (el) el.indeterminate = count > 0 && count < ids.length }}
            onChange={e => toggle(ids, e.target.checked)} />
          <span>{folder.name} 전체</span><small>{count}/{ids.length}권</small>
        </label>}
        {books.map(b => <label className="checkbox" key={b.id}>
          <input type="checkbox" checked={selected.has(b.id)} onChange={e => toggle([b.id], e.target.checked)} />
          <BookIcon color={b.color} /><span>{b.name}</span><small>{counts.get(b.id)?.total ?? 0}개</small>
        </label>)}
      </div>
    })}</div>
  </fieldset>
}

export function QuizOptions({ lib, group, current, onStart, onClose }: {
  lib: Library, group: string, current?: Word[],
  onStart: (words: Word[], limit: number, mode: QuizMode) => void, onClose: () => void,
}) {
  const [books, setBooks] = useState(() => new Set(lib.books.filter(b => b.id === group).map(b => b.id)))
  const [selection, setSelection] = useState(current ? 'current' : books.size ? 'books' : group)
  const [size, setSize] = useState('10')
  const [custom, setCustom] = useState('')
  const [order, setOrder] = useState<'random' | 'oldest'>('random')
  const [unknown, setUnknown] = useState(false)
  const [mode, setMode] = useState(modes[3])
  const available = quizRange(lib.words, selection, books, current, unknown)
  const count = quizCount(size, custom, available.length)
  return <Modal title="퀴즈 만들기" onClose={onClose} className="quiz-options">
    <form onSubmit={e => { e.preventDefault(); if (count) onStart(available, count, { ...mode, order }) }}>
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
      <div className="quiz-pair">
        <label>출제 범위<select value={selection} onChange={e => setSelection(e.target.value)}>
          {current && <option value="current">현재 목록</option>}
          <option value="books">단어장 선택</option>
          <option value="all">전체 단어</option><option value="stars">즐겨찾기</option><option value="wrong">오답 노트</option>
        </select></label>
        <label>출제 순서<select value={order} onChange={e => setOrder(e.target.value === 'oldest' ? 'oldest' : 'random')}>
          <option value="random">무작위</option><option value="oldest">등록순</option>
        </select></label>
      </div>
      {selection === 'books' && <QuizBooks lib={lib} selected={books} change={setBooks} />}
      <div className="quiz-pair">
        <label>문제 수<select value={size} onChange={e => setSize(e.target.value)}>
          {[5, 10, 20, 30].map(n => <option key={n} value={n}>{n}문제</option>)}<option value="all">전체</option>
          <option value="custom">직접 입력</option>
        </select></label>
        {size === 'custom' ? <label>직접 입력{available.length > 0 && <small>1~{available.length}문제</small>}
          <input type="text" inputMode="numeric" value={custom}
            disabled={!available.length} aria-invalid={!!available.length && !count}
            placeholder={available.length ? '1~' + available.length : '0'} onChange={e => setCustom(e.target.value)} /></label>
          : <span className="quiz-available">최대 {available.length}문제</span>}
      </div>
      <label className="checkbox"><input type="checkbox" checked={unknown} onChange={e => setUnknown(e.target.checked)} />미암기 단어만 출제</label>
      <p role="status" className={!count ? 'error' : 'hint'}>{selection === 'books' && !books.size
        ? '단어장을 한 권 이상 선택해 주세요.' : !available.length ? '이 범위에 출제할 단어가 없어요.'
        : !count ? '1부터 ' + available.length + '까지 정수로 입력해 주세요.'
        : mode.format === 'typing' && mode.target === 'meaning'
        ? '저장한 뜻이 여러 개라면 하나만 입력해도 돼요.' : '틀린 단어는 오답 노트에 모아 둘게요.'}</p>
      <button className="btn primary full" disabled={!count}>퀴즈 시작하기 ({count}문제)</button>
    </form>
  </Modal>
}
