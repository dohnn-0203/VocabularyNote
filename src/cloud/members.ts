import { canConnect, connection, LocalSetupError, onPages } from './connection.ts'
import { connect, LibrarySync } from './sync.ts'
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

async function baseUrl() {
  if (!canConnect) throw new LocalSetupError()
  return onPages ? new URL('/members/', (await connection()).endpoint).href : '/_local/members/'
}
async function request<T>(path: string, bearer?: string, body?: object): Promise<T> {
  const headers: Record<string,string> = {}
  if (bearer) headers.Authorization = 'Bearer ' + bearer
  if (body) headers['Content-Type'] = 'application/json'
  const res = await fetch(await baseUrl() + path, {
    method: body ? 'POST' : 'GET', credentials:'omit', cache:'no-store', redirect:'error',
    referrerPolicy:'same-origin', headers, body:body ? JSON.stringify(body) : undefined,
    signal:AbortSignal.timeout(18000),
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw new MembershipError(data?.error || 'unavailable')
  return data
}

export function adminAccess(credential: string): AdminAccess {
  return {
    async list() {
      const {members} = await request<{members:Member[]}>('admin',credential)
      if (!Array.isArray(members)) throw new MembershipError('unavailable')
      return members
    },
    async decide({id,transition},action) {
      await request('admin',credential,{id,transition,action})
    },
  }
}

type Result = {state:'admin' | 'pending' | 'guest'} |
  {state:'active', session:string, expires:number, label:string}
async function memberLogin(data:Result, provider:'google' | 'password'):Promise<Session> {
  if (data.state !== 'active') throw new MembershipError(data.state)
  const {session, expires, label} = data
  if (!session || !Number.isFinite(expires) || expires <= Date.now()) throw new MembershipError('invalid')
  const access = new AbortController()
  const api = connect(await baseUrl() + 'library',session, () => access.abort())
  const remote = await api.fetchLibrary()
  if (!remote) throw new MembershipError('unavailable')
  const initial = emptyLibrary()
  if (provider === 'password') initial.name = label.slice(0,20)
  return {
    provider, expires, sync: new LibrarySync(api,remote.library ?? initial,remote.revision),
    member: {
      revoked:access.signal,
      async check() {
        try { await request('status',session) }
        catch (error) {
          if (error instanceof MembershipError && ['revoked','invalid'].includes(error.message)) access.abort()
        }
      },
      async logout() { await request('logout',session,{}) },
    },
  }
}

export async function googleMembership(token: string, intent: Intent) {
  const data = await request<Result>('google',token,{intent})
  if (data.state === 'admin') return adminAccess(token)
  return memberLogin(data,'google')
}
export async function passwordLogin(username: string, password: string, intent: Intent) {
  const data = await request<Result>('password', undefined, {username:username.trim(),password,intent})
  return memberLogin(data,'password')
}
