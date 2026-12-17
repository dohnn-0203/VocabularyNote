import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { QuizAnswers, Word } from './model'
import { answerError, withAnswers } from './quiz'

type Target = keyof QuizAnswers

export function AnswerFields({ target, values, change }: {
  target: Target, values: string[], change: (values: string[]) => void,
}) {
  const label = target === 'term' ? '영단어' : '뜻'
  const error = answerError(values, target)
  return <fieldset className="answer-fields">
    <legend>추가 정답 ({label})</legend>
    {values.map((value, i) => <div key={i}>
      <input aria-label={label + ' 추가 정답 ' + (i + 1)} value={value} autoComplete="off"
        onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })}
        autoCapitalize="none" maxLength={target === 'term' ? 100 : 250} placeholder={label + ' 입력'}
        onChange={e => change(values.map((v, j) => i === j ? e.target.value : v))} />
      <button type="button" className="icon" aria-label={label + ' 추가 정답 ' + (i + 1) + ' 삭제'}
        onClick={() => change(values.filter((_, j) => i !== j))}><X size={18} /></button>
    </div>)}
    {error && <p className="error" role="alert">{error}</p>}
    <button type="button" className="text-link" disabled={!!error} onClick={() => change([...values, ''])}>
      <Plus size={16} />{label} 추가</button>
  </fieldset>
}

export function ReviewAnswers({ word, target, submitted, correct, save }: {
  word: Word, target: Target, submitted: string, correct: boolean, save: (word: Word) => void,
}) {
  const saved = word.quizAnswers?.[target] ?? []
  const [values, change] = useState(saved)
  const [updated, setUpdated] = useState(false)
  const dirty = values.length !== saved.length || values.some((value, i) => value !== saved[i])
  return <details className="extra-answers">
    <summary>추가 정답 관리 ({saved.length}개)</summary>
    <form onSubmit={event => {
      event.preventDefault()
      if (!dirty || answerError(values, target)) return
      const next = withAnswers(word, target, values)
      save(next)
      change(next.quizAnswers?.[target] ?? [])
      setUpdated(true)
    }}>
      <p className="hint">저장하면 이번 답을 다시 채점하고 다음 퀴즈에도 반영해요.</p>
      {!correct && submitted.length <= (target === 'term' ? 100 : 250) && !values.includes(submitted) &&
        <button type="button" className="btn" onClick={() => change([...values, submitted])}>내 답을 추가 정답으로 넣기</button>}
      <AnswerFields target={target} values={values} change={change} />
      <button className="btn primary" disabled={!dirty || !!answerError(values, target)}>추가 정답 저장</button>
      {updated && !dirty && <p role="status" className="hint">추가 정답을 저장했어요.</p>}
    </form>
  </details>
}
