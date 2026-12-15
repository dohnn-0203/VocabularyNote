import { useEffect, useState, useSyncExternalStore } from 'react'
import { CloudCheck, CloudOff, CloudUpload, Download, LogIn, LogOut, ShieldCheck, UserRoundPlus, RefreshCw } from 'lucide-react'
import { Confirm } from '../ui'
import { Login } from './Login'
import { MembershipError, type OpenLogin, type Intent } from './members'
import { downloadLibrary } from '../Editors'
import { consumeCallback, signOut } from './auth'
import { canConnect } from './connection'
import type { Session } from './auth'
import type { Phase } from './sync'


const loginAttempt = consumeCallback()
function subscribePage(notify: () => void) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}
const pageHash = () => location.hash
const labels: Record<Phase, string> = {
  saved: '동기화 완료', pending: '저장 대기 중', saving: '저장 중', offline: '연결을 확인해 주세요',
  conflict: '다른 기기에서도 수정했어요', expired: '로그인이 만료됐어요',
  full: '동기화 용량을 초과했어요', invalid: '단어장을 확인할 수 없어요',
}

async function endSession(session: Session) {
  // Finish a pending auto-save before invalidating the credential it needs.
  const { sync } = session
  if (sync.snapshot().phase === 'saving') await sync.run()
  if (sync.snapshot().phase === 'pending') await sync.run()
  try { await session.member?.logout() }
  catch { /* End the local session even when the network is unavailable. */ }
  await signOut(session.provider)
}

export function Notebook({ Workspace }: { Workspace: React.ComponentType<{ session?: Session, onLogin: OpenLogin }> }) {
  const [session, setSession] = useState<Session>()
  const [pending, setPending] = useState(loginAttempt)
  const [login, setLogin] = useState<Intent>()
  const [error, setError] = useState<unknown>()
  const hash = useSyncExternalStore(subscribePage, pageHash)
  const needsLogin = !session && (hash === '#books' || hash === '#history')
  function closeLogin() {
    setLogin(undefined); setError(undefined); setPending(undefined)
    if (needsLogin) location.replace('#dictionary')
  }
  useEffect(() => {
    if (!pending) return
    let active = true
    pending.then(next => {
      if (active) { setSession(next); setLogin(undefined); setPending(undefined) }
    }, failure => {
      if (active) { setError(failure); setPending(undefined); setLogin('login') }
    })
    return () => { active = false }
  }, [pending])
  useEffect(() => {
    const member = session?.member
    if (!member) return
    function revoke() {
      setSession(undefined)
      setLogin('login')
      setError(new MembershipError('revoked'))
      location.replace('#dictionary')
    }
    if (member.revoked.aborted) { revoke(); return }
    const check = () => { if (!document.hidden) void member.check() }
    member.revoked.addEventListener('abort',revoke)
    const timer = setInterval(check, 30000)
    window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check)
    return () => {
      clearInterval(timer)
      member.revoked.removeEventListener('abort',revoke)
      window.removeEventListener('focus',check)
      document.removeEventListener('visibilitychange',check)
    }
  }, [session])
  if (pending) return <main className="connection"><img src="./duck.webp" alt="" width={150} />
    <h1>단어장을 불러오고 있어요</h1><button className="text-link" onClick={closeLogin}>돌아가기</button></main>
  return <>
    <Workspace key={session ? 'signed-in' : 'visitor'} session={session} onLogin={(intent = 'login') => { setError(undefined); setLogin(intent) }} />
    {canConnect && !session && (login || needsLogin) && <Login initial={login ?? 'login'} failure={error}
      onSession={next => { setSession(next); setLogin(undefined); setError(undefined) }}
      history={hash === '#history'} onClose={closeLogin} />}
  </>
}

export function ProfileAccount({ session, onLogin, onAdmin }: { session?: Session, onLogin: OpenLogin, onAdmin: () => void }) {
  if (session) return <>
    {session.admin && <button onClick={onAdmin}><ShieldCheck size={17} />어드민</button>}
    <button onClick={() => endSession(session)}><LogOut size={17} />로그아웃</button>
  </>
  return canConnect && <>
    <button onClick={() => onLogin()}><LogIn size={17} />로그인</button>
    <button onClick={() => onLogin('signup')}><UserRoundPlus size={17} />회원가입</button>
  </>
}

function CloudBar({ session, phase, dirty }: { session: Session, phase: Phase, dirty: boolean }) {
  const { sync } = session
  const [choice, setChoice] = useState<'use-cloud' | 'use-device'>()
  const [busy, setBusy] = useState(false)
  const ok = ['saved', 'saving', 'pending'].includes(phase)
  const Badge = phase === 'saved' ? CloudCheck : ok ? CloudUpload : CloudOff
  useEffect(() => {
    if (phase !== 'pending') return
    const id = setTimeout(() => void sync.run(), 800)
    return () => clearTimeout(id)
  }, [phase, sync, sync.snapshot().library])
  useEffect(() => {
    function poll() {
      if (document.hidden || document.querySelector('dialog[open]')) return
      const current = sync.snapshot()
      if (current.phase === 'saved' || current.phase === 'offline') void sync.run()
    }
    function visibility() {
      if (!document.hidden) poll()
      else if (sync.snapshot().phase === 'pending') void sync.run()
    }
    const interval = setInterval(poll, 60000)
    const expiry = setTimeout(() => {
      if (!sync.snapshot().dirty) endSession(session)
      else void sync.run()
    }, Math.max(session.expires - Date.now(), 0) + 1000)
    window.addEventListener('focus', poll)
    window.addEventListener('online', poll)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(interval); clearTimeout(expiry)
      window.removeEventListener('focus', poll)
      window.removeEventListener('online', poll)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [sync, session])
  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  async function run(resolution?: 'use-cloud' | 'use-device') {
    setBusy(true); setChoice(undefined)
    try { await sync.run(resolution) } finally { setBusy(false) }
  }
  return <div className={'cloud-bar ' + (ok ? '' : 'warning')}>
    <span role="status"><Badge size={17} />{ok ? '내 단어장 · ' : ''}{labels[phase]}</span>
    {dirty && !ok && <button onClick={() => downloadLibrary(sync.snapshot().library)}><Download size={15} />이 기기 백업</button>}
    {phase === 'conflict' ? <>
      <button onClick={() => setChoice('use-cloud')} disabled={busy}>서버 내용 불러오기</button>
      <button onClick={() => setChoice('use-device')} disabled={busy}>이 기기 내용 올리기</button>
    </> : phase === 'expired' ? <button onClick={() => endSession(session)}>로그아웃</button>
      : <button disabled={busy || phase === 'saving'} onClick={() => run()}><RefreshCw size={14} />지금 동기화</button>}
    {!ok && dirty && <p>변경 내용이 이 탭에만 있어요. 나가기 전에 백업을 저장해 주세요.</p>}
    {choice && <Confirm title="한쪽 단어장으로 교체할까요?" message={choice === 'use-cloud' ?
      '현재 기기의 변경 사항을 잃게 돼요. 필요한 내용은 먼저 백업해 주세요.' :
      '다른 기기에서 저장한 서버의 단어장을 이 기기의 전체 내용으로 교체해요.'}
      accept="교체" onClose={() => setChoice(undefined)} onAccept={() => run(choice)} />}
  </div>
}

export function AccountBar({ session, onLogin }: { session?: Session, onLogin: OpenLogin }) {
  if (!canConnect) return null
  if (session) return <CloudBar session={session} {...session.sync.snapshot()} />
  return <div className="cloud-bar demo"><span>로그인 전에는 변경 사항이 저장되지 않아요.</span>
    <div className="auth-links">
      <button onClick={() => onLogin()}><LogIn size={16} />로그인</button>
      <button onClick={() => onLogin('signup')}>회원가입</button>
    </div>
  </div>
}
