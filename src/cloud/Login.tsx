import { useEffect, useState } from 'react'
import { ArrowLeft, Clock3, Eye, EyeOff, Mail, UserRound, UserRoundPlus } from 'lucide-react'
import { Modal } from '../ui'
import { callback, onPages } from './connection'
import { emailLogin, googleRedirect, loginMessage, type Session } from './auth'
import { MembershipError, passwordLogin, type Intent } from './members'

const passwordAutocomplete = { signup: 'new-password', login: 'current-password' }

type Props = {
  initial: Intent, failure?: unknown, onClose: () => void, history: boolean,
  onSession: (session: Session) => void,
}

export function Login({ initial, failure, onClose, history, onSession }: Props) {
  const [intent, setIntent] = useState<Intent>(initial)
  const [idForm, setIdForm] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState(failure)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const signup = intent === 'signup'
  const pending = error instanceof MembershipError && error.message === 'pending'
  const embedded = onPages && /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent)
  useEffect(() => {
    function ready() { setBusy(false) }
    window.addEventListener('pageshow', ready)
    return () => window.removeEventListener('pageshow', ready)
  }, [])
  function change(next: Intent, form = false) {
    setIntent(next); setIdForm(form); setShow(false); setError(undefined)
    setPassword(''); setConfirm('')
  }
  async function submit(action: 'google' | 'email' | 'password') {
    if (busy) return
    if (action === 'password' && signup && password !== confirm) {
      setError('비밀번호가 일치하지 않아요.'); return
    }
    setBusy(true); setError(undefined)
    try {
      if (action === 'google') await googleRedirect(intent)
      else if (action === 'email') await emailLogin()
      else onSession(await passwordLogin(username, password, intent))
    } catch (err) {
      setError(err); setBusy(false)
      if (err instanceof MembershipError && err.message === 'pending') {
        setPassword(''); setConfirm('')
      }
    }
  }
  const title = pending ? '가입 승인 대기' : signup ? '회원가입' : history ? '학습 기록 로그인' : '내 단어장 로그인'
  return <Modal title={title} className="compact login" onClose={onClose}>
    {pending ? <div className="application-sent">
      <span><Clock3 size={30} /></span>
      <h3>가입 요청을 보냈어요</h3>
      <p>관리자가 수락하면 가입한 방법으로 로그인해 주세요. 기다리는 동안 영어사전을 사용할 수 있어요.</p>
      <button className="btn full primary" onClick={onClose}>사전으로 돌아가기</button>
      <button className="text-link" onClick={() => change('login')}>다시 로그인</button>
    </div> : <>
      {idForm ? <>
        <button className="text-link auth-back" onClick={() => change(intent)} disabled={busy}><ArrowLeft size={15}/>다른 방법 선택</button>
        <form className="identity-form" onSubmit={e => { e.preventDefault(); void submit('password') }}>
          <label>아이디
            <input required autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} aria-label="아이디"
              minLength={3} maxLength={24} pattern="[A-Za-z0-9가-힣][A-Za-z0-9가-힣._\-]{2,23}"
              value={username} placeholder={signup ? '3~24자로 입력하세요' : '아이디를 입력하세요'} onChange={e => setUsername(e.target.value)} />
            {signup && <span className="entry-rule">한글, 영문, 숫자를 사용하세요. 두 번째 글자부터는 점, 밑줄, 하이픈도 쓸 수 있어요.</span>}
          </label>
          <label>비밀번호
            <span className="secret-input">
              <input type={show ? 'text' : 'password'} required minLength={12} maxLength={128} aria-label="비밀번호"
                autoComplete={passwordAutocomplete[intent]} placeholder={signup ? '12자 이상 입력하세요' : '비밀번호를 입력하세요'}
                value={password} onChange={e => setPassword(e.target.value)} />
              <button className="icon" type="button" aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
                onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
            </span>
          </label>
          {signup && <label>비밀번호 확인
            <input type="password" required minLength={12} maxLength={128} autoComplete="new-password"
              placeholder="비밀번호를 다시 입력하세요" value={confirm} onChange={e => setConfirm(e.target.value)} />
          </label>}
          <button className="btn primary full" disabled={busy}>{busy ? '확인 중…' : signup ? '가입 요청 보내기' : '로그인'}</button>
        </form>
      </> : <>
        <img src="./duck.webp" alt="" width={128}/>
        <p>{signup ? '가입 방법을 선택해 주세요. 관리자가 승인한 뒤 개인 단어장을 사용할 수 있어요.'
          : history ? '로그인하면 학습 기록과 달성한 목표를 확인할 수 있어요.' : '로그인하면 내 단어장이 자동으로 동기화돼요.'}</p>
        {embedded && <div className="open-browser">
          앱 안에서는 Google 로그인이 차단될 수 있어요. 이 주소를 Chrome이나 Safari에서 열어 주세요.
          <button className="text-link" onClick={async () => {
            try { await navigator.clipboard.writeText(callback); setCopied(true) }
            catch { setError('vocanote.pages.dev 주소를 길게 눌러 복사해 주세요.') }
          }}>{copied ? '주소를 복사했어요' : 'vocanote.pages.dev 주소 복사'}</button>
        </div>}
        <button className="btn full primary" disabled={busy} onClick={() => submit('google')}>
          {signup ? 'Google로 가입 요청' : 'Google 계정으로 계속하기'}
        </button>
        <button className="btn full" disabled={busy} onClick={() => change(intent,true)}>
          {signup ? <UserRoundPlus size={17}/> : <UserRound size={17}/>}
          {signup ? '아이디로 회원가입' : '아이디와 비밀번호로 로그인'}
        </button>
        {!signup && <button className="text-link legacy-signin" disabled={busy} onClick={() => submit('email')}>
          <Mail size={16}/>기존 이메일 계정으로 로그인
        </button>}
      </>}
      {error != null && <p role="alert" className="error">{typeof error === 'string' ? error : loginMessage(error)}</p>}
      <div className="auth-switch">{signup ? '이미 가입하셨나요?' : '처음 오셨나요?'}
        <button className="text-link" disabled={busy} onClick={() => change(signup ? 'login' : 'signup')}>{signup ? '로그인' : '회원가입'}</button>
      </div>
      {!signup && <p className="hint">로그인 전에 담은 단어는 개인 단어장으로 옮겨지지 않아요.</p>}
    </>}
  </Modal>
}
