import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Inbox, RefreshCw, ShieldCheck, UserRound, UsersRound } from 'lucide-react'
import { Confirm, Modal } from '../ui'
import { loginMessage } from './auth'
import type { AdminAccess, Decision, Member } from './members'

const labels = { approve:'수락', reject:'거절', remove:'회원 삭제' }
const notice = { approve:'일반 회원으로 승인했어요.', reject:'가입 요청을 거절했어요.', remove:'게스트로 전환했어요.' }
const dates = new Intl.DateTimeFormat('ko-KR',{ year:'numeric',month:'2-digit',day:'2-digit' })

export function AdminPanel({access, onClose}: {access:AdminAccess, onClose:()=>void}) {
  const [filter,setFilter] = useState<Member['state']>('pending')
  const [rows,setRows] = useState<Member[]>([])
  const [busy,setBusy] = useState(true)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [choice,setChoice] = useState<{member:Member, action:Decision}>()
  const sequence = useRef(0)
  const load = useCallback(async () => {
    const id = ++sequence.current
    setBusy(true); setError(''); setMessage('')
    try {
      const list = await access.list()
      if (sequence.current === id) setRows(list)
    } catch (err) {
      if (sequence.current === id) { setRows([]); setError(loginMessage(err)) }
    } finally { if (sequence.current === id) setBusy(false) }
  },[access])
  useEffect(() => {
    void load()
    return () => { ++sequence.current }
  }, [load])

  async function decide(member: Member, action: Decision) {
    if (busy) return
    setChoice(undefined); setMessage(''); setError(''); setBusy(true)
    try {
      await access.decide(member,action)
      await load()
      setMessage(notice[action])
    } catch (err) { setError(loginMessage(err)); setBusy(false) }
  }

  const pending = filter === 'pending'
  const shown = rows.filter(m => m.state === filter)
  const requests = rows.filter(m => m.state === 'pending').length
  return <>
    <Modal title="어드민" className="member-manager" onClose={onClose}>
      <div className="manager-heading">
        <ShieldCheck size={20}/><h3>이용자 계정 관리</h3>
        <button className="icon" aria-label="회원 목록 새로고침" disabled={busy} onClick={load}><RefreshCw size={17}/></button>
      </div>
      <div className="member-filter" role="group" aria-label="계정 분류">
        <button aria-pressed={pending} onClick={() => setFilter('pending')}>가입 요청 <b>{requests}</b></button>
        <button aria-pressed={!pending} onClick={() => setFilter('active')}>회원 목록 <b>{rows.length - requests}</b></button>
      </div>
      {message && <p role="status" className="manager-success"><Check size={16}/>{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {busy ? <p role="status" className="manager-empty">확인 중…</p> :
        shown.length ? <ul className="member-rows">
          {shown.map(member => <li key={member.id}>
            <div className="member-identity">
              <span className="member-avatar"><UserRound size={18}/></span>
              <div><strong>{member.label}</strong>
                <small>
                  <span>{member.kind === 'google' ? 'Google' : '아이디'}</span>
                  <span>{pending ? '요청일' : '승인일'} {dates.format(member.changed)}</span>
                </small>
              </div>
            </div>
            <div className="member-actions">
              {pending ? <>
                <button className="btn" onClick={() => setChoice({member,action:'reject'})}>거절</button>
                <button className="btn primary" onClick={() => setChoice({member,action:'approve'})}>수락</button>
              </> : <button className="btn remove-member" onClick={() => setChoice({member,action:'remove'})}>회원 삭제</button>}
            </div>
          </li>)}
        </ul> : !error && <div className="manager-empty">
          {pending ? <Inbox size={32}/> : <UsersRound size={32}/>}
          {pending ? '대기 중인 가입 요청이 없어요.' : '아직 승인한 회원이 없어요.'}
        </div>}
      <p className="hint">{pending ? '수락한 회원은 다음 로그인부터 개인 단어장을 사용할 수 있어요.'
        : '회원을 삭제하면 게스트로 전환돼요. 기존 단어장은 보관되며 다시 승인해야 열 수 있어요.'}</p>
    </Modal>
    {choice && <Confirm title={choice.action === 'remove' ? '게스트로 전환할까요?' : '가입 요청을 ' + labels[choice.action] + '할까요?'}
      message={choice.member.label + (choice.action === 'remove' ? ' 계정의 접근을 중단하고 모든 로그인 세션을 종료해요. 단어장은 삭제되지 않아요.'
        : choice.action === 'approve' ? ' 계정에 개인 단어장과 학습 기록을 사용할 권한을 부여해요.'
        : ' 계정의 요청을 거절해요. 나중에 다시 가입을 요청할 수 있어요.')}
      danger={choice.action !== 'approve'} accept={labels[choice.action]} onClose={() => setChoice(undefined)}
      onAccept={() => void decide(choice.member,choice.action)}/>}
  </>
}
