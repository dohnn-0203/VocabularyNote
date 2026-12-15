import { useEffect, useState, useSyncExternalStore } from 'react'
import { CloudCheck, CloudOff, CloudUpload, Download, LogIn, LogOut, Mail, RefreshCw } from 'lucide-react'
import { Confirm, Modal } from '../ui'
import { downloadLibrary } from '../Editors'
import { consumeCallback, emailLogin, googleRedirect, loginMessage, signOut } from './auth'
import { callback, canConnect, LocalSetupError, onPages } from './connection'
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

function Login({ error, onClose, history }: {
  error: string, onClose: () => void, history: boolean
}) {
  const [message, setMessage] = useState(error)
  const [leaving, setLeaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const embedded = onPages && /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent)
  useEffect(() => {
    // The browser may restore this dialog from its back/forward cache.
    function ready() { setLeaving(false) }
    window.addEventListener('pageshow', ready)
    return () => window.removeEventListener('pageshow', ready)
  }, [])
  async function signIn(redirect: () => Promise<void>) {
    if (leaving) return
    setLeaving(true)
    setMessage('')
    try { await redirect() }
    catch (error) {
      setMessage(error instanceof LocalSetupError ? loginMessage(error) : '브라우저에서 세션 저장을 허용한 뒤 다시 시도해 주세요.')
      setLeaving(false)
    }
  }
  return <Modal title={history ? '학습 기록 로그인' : '내 단어장 로그인'} className="compact login" onClose={onClose}>
    <img src="./duck.webp" alt="" width={148} />
    <p>{history ? '로그인하면 학습 기록과 달성한 목표를 확인할 수 있어요.' : '로그인하면 내 단어장이 자동으로 동기화돼요.'}</p>
    {embedded && <div className="open-browser">
      앱 안에서는 Google 로그인이 차단될 수 있어요. 이 주소를 Chrome이나 Safari에서 열어 주세요.
      <button className="text-link" onClick={async () => {
        try { await navigator.clipboard.writeText(callback); setCopied(true) }
        catch { setMessage('vocanote.pages.dev 주소를 길게 눌러 복사해 주세요.') }
      }}>{copied ? '주소를 복사했어요' : 'vocanote.pages.dev 주소 복사'}</button>
    </div>}
    <button className="btn full primary redirect-google" disabled={leaving} onClick={() => signIn(googleRedirect)}>
      Google 계정으로 계속하기
    </button>
    <button className="btn full" disabled={leaving} onClick={() => signIn(emailLogin)}>
      <Mail size={18} />이메일과 비밀번호로 로그인
    </button>
    {message && <p role="alert" className="error">{message}</p>}
    <p className="hint">처음 등록한 소유자 계정을 선택해 주세요. 로그인 전에 추가한 단어는 개인 단어장으로 옮겨지지 않아요.</p>
  </Modal>
}

export function Notebook({ Workspace }: { Workspace: React.ComponentType<{ session?: Session, onLogin: () => void }> }) {
  const [session, setSession] = useState<Session>()
  const [pending, setPending] = useState(loginAttempt)
  const [login, setLogin] = useState(false)
  const [error, setError] = useState('')
  const hash = useSyncExternalStore(subscribePage, pageHash)
  const needsLogin = !session && (hash === '#books' || hash === '#history')
  function closeLogin() {
    setLogin(false); setError(''); setPending(undefined)
    if (needsLogin) location.replace('#dictionary')
  }
  useEffect(() => {
    if (!pending) return
    let active = true
    pending.then(next => {
      if (active) { setSession(next); setLogin(false); setPending(undefined) }
    }, failure => {
      if (active) { setError(loginMessage(failure)); setPending(undefined); setLogin(true) }
    })
    return () => { active = false }
  }, [pending])
  if (pending) return <main className="connection"><img src="./duck.webp" alt="" width={150} />
    <h1>단어장을 불러오고 있어요</h1><button className="text-link" onClick={closeLogin}>돌아가기</button></main>
  return <>
    <Workspace key={session ? 'owner' : 'visitor'} session={session} onLogin={() => { setError(''); setLogin(true) }} />
    {canConnect && (login || needsLogin) && <Login error={error} history={hash === '#history'} onClose={closeLogin} />}
  </>
}

export function ProfileAccount({ session, onLogin }: { session?: Session, onLogin: () => void }) {
  if (session) return <button onClick={() => signOut(session.provider)}><LogOut size={17} />로그아웃</button>
  return canConnect && <button onClick={onLogin}><LogIn size={17} />소유자 로그인</button>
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
      if (!sync.snapshot().dirty) signOut(session.provider)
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
    </> : phase === 'expired' ? <button onClick={() => signOut(session.provider)}>로그아웃</button>
      : <button disabled={busy || phase === 'saving'} onClick={() => run()}><RefreshCw size={14} />지금 동기화</button>}
    {!ok && dirty && <p>변경 내용이 이 탭에만 있어요. 나가기 전에 백업을 저장해 주세요.</p>}
    {choice && <Confirm title="한쪽 단어장으로 교체할까요?" message={choice === 'use-cloud' ?
      '현재 기기의 변경 사항을 잃게 돼요. 필요한 내용은 먼저 백업해 주세요.' :
      '다른 기기에서 저장한 서버의 단어장을 이 기기의 전체 내용으로 교체해요.'}
      accept="교체" onClose={() => setChoice(undefined)} onAccept={() => run(choice)} />}
  </div>
}

export function AccountBar({ session, onLogin }: { session?: Session, onLogin: () => void }) {
  if (!canConnect) return null
  if (session) return <CloudBar session={session} {...session.sync.snapshot()} />
  return <div className="cloud-bar demo"><span>로그인 전에는 변경 사항이 저장되지 않아요.</span>
    <button onClick={onLogin}><LogIn size={16} />로그인</button>
  </div>
}
