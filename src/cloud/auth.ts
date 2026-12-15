import { callback, canConnect, connection, LocalSetupError, onPages } from './connection'
import { emptyLibrary } from '../model'
import { ApiError, connect, LibrarySync } from './sync'
import type { Provider } from './sync'

const authorizationKey = 'vocanote.pkce.v1'
export type Session = { provider: Provider, sync: LibrarySync, expires: number }

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)))

export async function emailLogin() {
  const { authServer, emailClient } = await connection()
  const verifier = random(), state = random(), nonce = random()
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  sessionStorage.setItem(authorizationKey, JSON.stringify({
    verifier, state, nonce, started: Date.now(), returnToHistory: location.hash === '#history',
  }))
  const query = new URLSearchParams({ response_type: 'code', scope: 'openid email', client_id: emailClient,
    redirect_uri: callback, code_challenge_method: 'S256', code_challenge: encode(new Uint8Array(challenge)), state, nonce })
  location.assign(authServer + '/oauth2/authorize?' + query)
}

export function consumeCallback(): Promise<Session> | undefined {
  if (!canConnect) return
  const query = new URLSearchParams(location.search)
  if (!query.has('code') && !query.has('error')) return
  history.replaceState(null, '', callback)
  return finishLogin(query)
}

async function finishLogin(query: URLSearchParams) {
  const stored = sessionStorage.getItem(authorizationKey)
  sessionStorage.removeItem(authorizationKey)
  const record = stored && JSON.parse(stored)
  const code = query.get('code')
  if (!record || !code || query.has('error') || query.get('state') !== record.state ||
    Date.now() - record.started > 600000) throw new Error()
  const { authServer, emailClient } = await connection()
  const response = await fetch(authServer + '/oauth2/token', {
    method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: emailClient, redirect_uri: callback,
      code, code_verifier: record.verifier }),
  })
  if (!response.ok) throw new Error()
  const session = await startSession('email', (await response.json()).id_token, record.nonce)
  if (record.returnToHistory === true) history.replaceState(null, '', callback + '#history')
  return session
}

async function startSession(provider: Provider, token: string, nonce: string): Promise<Session> {
  // Read nonce and expiration for the UI only. Authorization is enforced on every API request.
  const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
  const claims = JSON.parse(atob(payload))
  if (!nonce || nonce !== claims.nonce || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now()) throw new Error()
  const api = connect((await connection()).endpoint + provider, token)
  const remote = await api.fetchLibrary()
  if (!remote) throw new Error()
  const library = remote.library ?? emptyLibrary()
  return { provider, sync: new LibrarySync(api, library, remote.revision), expires: claims.exp * 1000 }
}

type GoogleIdentity = {
  initialize: (options: { client_id: string, nonce: string, auto_select: false, callback: (data: { credential: string }) => void }) => void
  renderButton: (element: HTMLElement, options: Record<string, string | number>) => void
  disableAutoSelect: () => void
}
declare global {
  interface Window { google?: { accounts: { id: GoogleIdentity } } }
}

let googleScript: Promise<void> | undefined
export async function renderGoogle(button: HTMLElement, onSignIn: (pending: Promise<Session>) => void) {
  const { googleClient } = await connection()
  googleScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => { googleScript = undefined; reject(new Error()) }
    document.head.append(script)
  })
  await googleScript
  const google = window.google?.accounts.id
  if (!google) throw new Error()
  if (!button.isConnected || button.hasChildNodes()) return
  const nonce = random()
  google.initialize({ client_id: googleClient, auto_select: false, nonce, callback: ({ credential }) => {
    if (button.isConnected) onSignIn(startSession('google', credential, nonce))
  } })
  google.renderButton(button, { theme: 'outline', type: 'standard', size: 'large', locale: 'ko',
    text: 'continue_with', shape: 'rectangular', width: Math.min(350, button.clientWidth) })
}

export async function signOut(provider: Provider) {
  if (provider === 'email') {
    const { authServer, emailClient } = await connection()
    location.replace(authServer + '/logout?' + new URLSearchParams({ client_id: emailClient, logout_uri: callback }))
  } else {
    window.google?.accounts.id.disableAutoSelect()
    history.replaceState(null, '', callback)
    location.reload()
  }
}

export function loginMessage(error: unknown) {
  if (error instanceof LocalSetupError) return onPages
    ? '로그인 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
    : '로컬 서버에서 로그인 설정을 읽지 못했어요. 서버 상태를 확인해 주세요.'
  if (error instanceof ApiError && error.status === 403) return '등록된 소유자 계정만 로그인할 수 있어요.'
  if (error instanceof ApiError && error.status === 422) return '서버의 단어장 형식을 확인할 수 없어 동기화를 중단했어요.'
  return '로그인을 완료하지 못했어요. 연결과 계정을 확인한 뒤 다시 시도해 주세요.'
}
