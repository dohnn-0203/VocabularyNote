import { useState } from 'react'
import { ChevronLeft, ChevronRight, CircleCheck, GraduationCap, Target } from 'lucide-react'
import { localDate } from './model'
import type { Library } from './model'

export function History({ lib, editGoal }: { lib: Library, editGoal: () => void }) {
  const [offset, setOffset] = useState(0)
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - 6 + i - offset * 7)
    const stats = lib.days[localDate(date)]
    return { key: localDate(date), label: (date.getMonth() + 1) + '/' + date.getDate(), day: '일월화수목금토'[date.getDay()],
      count: stats?.studied.length ?? 0, correct: stats?.correct ?? 0, total: stats?.answers ?? 0 }
  })
  const total = days.reduce((n, d) => n + d.total, 0)
  const correct = days.reduce((n, d) => n + d.correct, 0)
  const max = Math.max(...days.map(d => d.count))
  return <section className="history panel">
    <div className="history-title"><h1>{lib.name}님의 학습 기록</h1><button className="btn" onClick={editGoal}>목표 설정</button></div>
    <div className="week"><button className="icon" aria-label="이전 주" onClick={() => setOffset(offset + 1)}><ChevronLeft size={19} /></button>
      <b>{days[0].key.replaceAll('-', '.')} – {days[6].key.replaceAll('-', '.')}</b>
      <button className="icon" aria-label="다음 주" disabled={!offset} onClick={() => setOffset(offset - 1)}><ChevronRight size={19} /></button></div>
    <div className="history-stats">
      <div><span><GraduationCap />학습한 단어</span><b>{days.reduce((n, d) => n + d.count, 0)}개</b></div>
      <div><span><CircleCheck />퀴즈 정답률</span><b>{total ? Math.round(correct / total * 100) + '%' : '–'}</b></div>
      <div><span><Target />목표 달성</span><b>{days.filter(d => d.count >= lib.goal).length}일</b></div>
    </div>
    <h2>일별 학습 단어</h2>
    {max === 0 && <p className="no-progress">이 기간에 학습한 단어가 없어요.</p>}
    <div className="chart" style={{ height: max ? 212 : 84 }}>{days.map(d => <div key={d.key} className={d.key === localDate() ? 'today' : ''}>
      <b>{d.count}</b><div style={{ height: d.count / (max || 1) * 120 + 4 }} /><span>{d.label}</span>{d.day}</div>)}</div>
    <p className="hint">암기 체크, 카드 학습, 퀴즈로 공부한 단어를 하루에 한 번씩 집계해요. 목표 달성 일수는 현재 목표인 하루 {lib.goal}개를 기준으로 계산해요.</p>
  </section>
}
