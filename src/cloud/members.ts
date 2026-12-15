import { canConnect, LocalSetupError, onPages } from './connection.ts'
import { ApiError, connect, LibrarySync } from './sync.ts'
import { emptyLibrary } from '../model.ts'
import type { Session } from './auth.ts'

export type Intent = 'login' | 'signup'
export type OpenLogin = (intent?: Intent) => void
export type Member = {
  id: string, label: string, state: 'pending' | 'active', kind: 'google' | 'password',
  changed: number, transition: string,
}
export type Decision = 'approve' | 'reject' | 'remove'
export type AdminAccess = {
  list: () => Promise<Member[]>,
  decide: (member: Member, action: Decision) => Promise<void>,
}
export class MembershipError extends Error {
  constructor(code: string) { super(code) }
}
export function memberMessage(error: MembershipError) {
  switch (error.message) {
    case 'pending': return '가입 요청이 접수됐어요. 관리자가 승인한 후 다시 로그인해 주세요.'
    case 'guest': return '아직 이용 권한이 없어요. 회원가입에서 가입을 요청해 주세요.'
    case 'expired': return '로그인 시간이 만료되었어요. 다시 로그인해 주세요.'
    case 'invalid': return '로그인 정보를 확인하고 다시 시도해 주세요.'
    case 'reserved': return '사용할 수 없는 아이디예요. 다른 아이디를 선택해 주세요.'
    case 'taken': return '이미 사용 중인 아이디예요. 기존 가입 요청은 같은 비밀번호로 확인할 수 있어요.'
    case 'registered': return '이미 승인된 계정이에요. 로그인해 주세요.'
    case 'input': return '아이디와 비밀번호의 입력 조건을 확인해 주세요.'
    case 'changed': return '계정 상태가 바뀌었어요. 새로고침 후 다시 시도해 주세요.'
    case 'slow': return '요청이 많아요. 1분 후 다시 시도해 주세요.'
    case 'forbidden': return '관리자 권한을 확인할 수 없어요. 다시 로그인해 주세요.'
    case 'revoked': return '이용 권한이 변경되었어요. 게스트로 전환합니다.'
    default: return '회원 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
}

// Only this non-authenticating tab/account binding is readable by the UI. The credential
// lives in an HttpOnly cookie and is accepted only alongside the matching binding.
export const sessionKey = 'vocanote.session.v1'
type Binding = {reference:string}
type Result = {state:'pending' | 'guest'} |
  {state:'active' | 'admin', provider:'google'|'password', expires:number, label:string, reference?:string}

function current() {
  try { return localStorage.getItem(sessionKey) } catch { return null }
}
function clear(reference:string) {
  if (current() === reference) localStorage.removeItem(sessionKey)
}

function baseUrl() {
  if (!canConnect) throw new LocalSetupError()
  return onPages ? '/api/members/' : '/_local/members/'
}
async function request<T>(path: string, auth?: string | Binding, body?: object): Promise<T> {
  const headers: Record<string,string> = {}
  if (typeof auth === 'string') headers.Authorization = 'Bearer ' + auth
  else if (auth) headers['X-VocaNote-Session'] = auth.reference
  if (body) headers['Content-Type'] = 'application/json'
  const res = await fetch(baseUrl() + path, {
    method: body ? 'POST' : 'GET', credentials:'same-origin', cache:'no-store', redirect:'error',
    referrerPolicy:'same-origin', headers, body:body ? JSON.stringify(body) : undefined,
    signal:AbortSignal.timeout(18000),
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new MembershipError(data?.error || (res.status===401 ? 'invalid' : 'unavailable'))
  return data
}

function adminAccess(binding:Binding, revoke:()=>void): AdminAccess {
  async function call<T>(body?:object) {
    try { return await request<T>('admin',binding,body) }
    catch (error) {
      if (unauthorized(error)) revoke()
      throw error
    }
  }
  return {
    async list() {
      const {members} = await call<{members:Member[]}>()
      if (!Array.isArray(members)) throw new MembershipError('unavailable')
      return members
    },
    async decide({id,transition},action) {
      await call({id,transition,action})
    },
  }
}

function unauthorized(error:unknown) {
  return error instanceof MembershipError && ['revoked','invalid','expired'].includes(error.message) ||
    error instanceof ApiError && [401,403].includes(error.status)
}

async function memberLogin(data:Result, restore?:string):Promise<Session> {
  if (data.state !== 'active' && data.state !== 'admin') throw new MembershipError(data.state)
  const {expires,label,provider} = data
  const reference = restore ?? data.reference
  if (!reference || !['google','password'].includes(provider) || !Number.isFinite(expires) ||
      data.state === 'admin' && provider !== 'google') throw new MembershipError('invalid')
  if (expires <= Date.now()) throw new MembershipError('expired')
  const access = new AbortController()
  const binding = {reference}
  const revoke = () => { clear(reference); access.abort() }
  const api = connect(baseUrl() + 'library',binding,revoke)
  const remote = await api.fetchLibrary()
  if (!remote) throw new MembershipError('unavailable')
  if (expires <= Date.now()) throw new MembershipError('expired')
  if (restore && current() !== restore) throw new MembershipError('revoked')
  if (!restore) {
    try { localStorage.setItem(sessionKey,reference) } catch { /* This tab can still use the cookie. */ }
  }
  const initial = emptyLibrary()
  if (provider === 'password') initial.name = label.slice(0,20)
  return {
    provider, expires, sync: new LibrarySync(api,remote.library ?? initial,remote.revision,remote.offline),
    admin:data.state === 'admin' ? adminAccess(binding,revoke) : undefined,
    member: {
      revoked:access.signal,
      reference,
      forget:() => clear(reference),
      async check() {
        try { await request('status',binding) }
        catch (error) { if (unauthorized(error)) revoke() }
      },
      async logout() {
        clear(reference)
        await request('logout',binding,{})
      },
    },
  }
}

export function restoreSession(): Promise<Session | undefined> | undefined {
  if (!canConnect) return
  const reference = current()
  if (!reference) return
  // Revalidate on every reload. Never calculate a fresh expiration during restoration.
  return request<Result>('session',{reference}).then(data => memberLogin(data,reference)).catch(error => {
    if (!unauthorized(error)) throw error
    clear(reference)
    return undefined
  })
}

// Timers can pause while a device sleeps. Also check the original deadline when the page resumes.
type EndReason = 'expired' | 'revoked' | 'other-tab'
export function watchSession({member,expires}:Session, leave:(reason:EndReason)=>void) {
  function finish(reason:EndReason) {
    stop()
    member?.forget()
    leave(reason)
  }
  const expire = () => finish('expired')
  const revoke = () => finish(Date.now() >= expires ? 'expired' : 'revoked')
  const check = () => {
    if (Date.now() >= expires) expire()
    else if (!document.hidden) void member?.check()
  }
  const changed = (event:StorageEvent) => {
    if (member && (event.key === sessionKey || event.key === null) && event.newValue !== member.reference) {
      finish(Date.now() >= expires ? 'expired' : 'other-tab')
    }
  }
  const expiry = setTimeout(expire,Math.max(0,expires-Date.now()))
  const timer = setInterval(check,30000)
  function stop() {
    clearTimeout(expiry)
    clearInterval(timer)
    member?.revoked.removeEventListener('abort',revoke)
    window.removeEventListener('focus',check)
    window.removeEventListener('pageshow',check)
    window.removeEventListener('storage',changed)
    document.removeEventListener('visibilitychange',check)
  }
  member?.revoked.addEventListener('abort',revoke)
  window.addEventListener('focus',check)
  window.addEventListener('pageshow',check)
  window.addEventListener('storage',changed)
  document.addEventListener('visibilitychange',check)
  if (member?.revoked.aborted || expires <= Date.now()) revoke()
  return stop
}

export async function googleMembership(token: string, intent: Intent) {
  return memberLogin(await request<Result>('google',token,{intent}))
}
export async function passwordLogin(username: string, password: string, intent: Intent) {
  return memberLogin(await request<Result>('password', undefined, {username:username.trim(),password,intent}))
}
