import { useEffect, useRef, useState } from 'react'
import { CloudCheck, CloudOff, CloudUpload, Download, LogIn, LogOut, Mail, RefreshCw } from 'lucide-react'
import { Confirm, Modal } from '../ui'
import { downloadLibrary } from '../Editors'
import { consumeCallback, emailLogin, hosted, loginMessage, renderGoogle, signOut } from './auth'
import { canConnect, configureDevice, configured, forgetDevice } from './connection'
import type { Session } from './auth'
import type { Phase } from './sync'


const loginAttempt = consumeCallback()
const labels: Record<Phase, string> = {
  saved: '동기화 완료', pending: '저장 대기 중', saving: '저장 중', offline: '연결을 확인해 주세요',
  conflict: '다른 기기에서도 수정했어요', expired: '로그인이 만료됐어요',
  full: '동기화 용량을 초과했어요', invalid: '단어장을 확인할 수 없어요',
}

function Login({ start, error, onClose }: {
  start: (pending: Promise<Session>) => void, error: string, onClose: () => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState(error)
  const [loaded, setLoaded] = useState(false)
  const [linked, setLinked] = useState(configured)
  const picker = useRef<HTMLInputElement>(null)
  async function setup(file?: File) {
    if (!file) return
    try {
      if (file.size > 1024) throw new Error()
      configureDevice(await file.text())
      setMessage('')
      setLinked(true)
    } catch {
      setMessage('연결 파일이 맞는지, 브라우저에서 사이트 저장을 허용했는지 확인해 주세요.')
    }
  }
  useEffect(() => {
    if (!linked) return
    let active = true
    renderGoogle(container.current!, start).then(() => { if (active) setLoaded(true) }).catch(() => {
      if (active) setMessage('Google 로그인을 불러올 수 없어요. 이메일로 로그인하거나 다시 열어 주세요.')
    })
    return () => { active = false }
  }, [start, linked])
  if (!linked) return <Modal title="소유자 기기 연결" className="compact login" onClose={onClose}>
    <img src="./duck.webp" alt="" width={130} />
    <p>처음 쓰는 브라우저에서 한 번만<br />개인 연결 파일을 선택해 주세요.</p>
    <input hidden type="file" ref={picker} accept=".json,application/json" aria-label="개인 연결 파일"
      onChange={e => { void setup(e.target.files?.[0]); e.target.value = '' }} />
    <button className="btn full primary" onClick={() => picker.current?.click()}>연결 파일 선택</button>
    {message && <p role="alert" className="error">{message}</p>}
    <p className="hint">본인이 보관한 설정 파일만 사용하세요. 파일은 이 브라우저에서만 읽고 보관해요. 단어장 백업이나 비밀번호는 필요 없어요.</p>
    <button className="text-link connection-action" onClick={onClose}>체험 계속하기</button>
  </Modal>
  return <Modal title="내 단어장 로그인" className="compact login" onClose={onClose}>
    <img src="./duck.webp" alt="" width={148} />
    <p>PC와 휴대폰에서 학습을 이어 가세요.</p>
    <div ref={container} className="google-login" />
    {!loaded && !message && <p className="hint">Google 로그인을 준비하고 있어요.</p>}
    <button className="btn full primary" onClick={() => emailLogin().catch(() => setMessage('로그인하려면 브라우저에서 세션 저장을 허용해 주세요.'))}>
      <Mail size={18} />이메일과 비밀번호로 로그인
    </button>
    {message && <p role="alert" className="error">{message}</p>}
    <p className="hint">등록된 소유자만 로그인할 수 있어요. 체험 중에 변경한 내용은 개인 단어장으로 옮겨지지 않아요.</p>
    <button className="text-link connection-action" onClick={() => {
      try { forgetDevice(); setLinked(false); setLoaded(false); setMessage('') }
      catch { setMessage('이 브라우저의 사이트 저장 설정을 확인해 주세요.') }
    }}>이 브라우저의 연결 설정 지우기</button>
  </Modal>
}

export function Notebook({ Workspace }: { Workspace: React.ComponentType<{ session?: Session, onLogin: () => void }> }) {
  const [session, setSession] = useState<Session>()
  const [pending, setPending] = useState(loginAttempt)
  const [login, setLogin] = useState(false)
  const [error, setError] = useState('')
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
    <h1>단어장을 불러오고 있어요</h1><button className="text-link" onClick={() => { setPending(undefined); setLogin(false) }}>체험으로 돌아가기</button></main>
  return <>
    <Workspace key={session ? 'owner' : 'visitor'} session={session} onLogin={() => { setError(''); setLogin(true) }} />
    {login && canConnect && <Login start={setPending} error={error} onClose={() => setLogin(false)} />}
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
  if (!hosted) return null
  if (session) return <CloudBar session={session} {...session.sync.snapshot()} />
  return <div className="cloud-bar demo"><span>예시 단어장 체험 중 · 새로고침하면 초기화돼요</span>
    {canConnect && <button onClick={onLogin}><LogIn size={16} />로그인</button>}
  </div>
}
