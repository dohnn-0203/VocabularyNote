import { callback, canConnect, connection, LocalSetupError, onPages } from './connection.ts'
import { emptyLibrary } from '../model.ts'
import { ApiError, connect, LibrarySync } from './sync.ts'
import type { Provider } from './sync'

const authorizationKey = 'vocanote.pkce.v1'
const googleKey = 'vocanote.google.redirect.v1'
class GoogleCallbackError extends Error {}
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

// Same-tab OpenID Connect for mobile browsers that close or block popup windows.
export async function googleRedirect() {
  if (!canConnect || !onPages) throw new LocalSetupError()
  const { googleClient } = await connection()
  const state = random(), nonce = random()
  sessionStorage.setItem(googleKey, JSON.stringify({
    state, nonce, started: Date.now(), returnToHistory: location.hash === '#history',
  }))
  const query = new URLSearchParams({
    client_id: googleClient, redirect_uri: callback, response_type: 'id_token', response_mode: 'fragment',
    scope: 'openid email', prompt: 'select_account', state, nonce,
  })
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + query)
}

async function finishGoogle(fragment: URLSearchParams) {
  const stored = sessionStorage.getItem(googleKey)
  sessionStorage.removeItem(googleKey)
  const record = stored && JSON.parse(stored)
  const token = fragment.get('id_token')
  if (!record || !token || fragment.has('error') || fragment.has('access_token') ||
      fragment.getAll('id_token').length !== 1 || fragment.getAll('state').length !== 1 ||
      !record.state || fragment.get('state') !== record.state || !Number.isFinite(record.started) ||
      record.started > Date.now() || Date.now() - record.started > 600000) throw new GoogleCallbackError()
  const session = await startSession('google', token, record.nonce)
  if (record.returnToHistory === true) history.replaceState(null, '', callback + '#history')
  return session
}

export function consumeCallback(): Promise<Session> | undefined {
  if (!canConnect) return
  if (onPages) {
    const fragment = new URLSearchParams(location.hash.slice(1))
    if (fragment.has('id_token') || fragment.has('error') || fragment.has('access_token')) {
      // Strip the entire response synchronously before rendering or starting any requests.
      history.replaceState(null, '', callback)
      return finishGoogle(fragment)
    }
  }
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

type GoogleResponse = { credential: string, state?: string }
type GoogleIdentity = {
  initialize: (options: { client_id: string, nonce: string, auto_select: false, callback: (data: GoogleResponse) => void }) => void
  renderButton: (element: HTMLElement, options: Record<string, string | number | (() => void)>) => void
  disableAutoSelect: () => void
}
declare global {
  interface Window { google?: { accounts: { id: GoogleIdentity } } }
}

type StartLogin = (pending: Promise<Session>) => void
let googleReady: Promise<GoogleIdentity> | undefined
let activeButton: { button: HTMLElement, state: string, start: StartLogin } | undefined

async function setupGoogle() {
  const { googleClient } = await connection()
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    function failed() {
      clearTimeout(timer)
      script.remove()
      reject(new Error())
    }
    const timer = setTimeout(failed, 12000)
    script.onload = () => { clearTimeout(timer); resolve() }
    script.onerror = failed
    document.head.append(script)
  })
  const google = window.google?.accounts.id
  if (!google) throw new Error()
  // GIS has one configuration per page. Match each response to the dialog that opened it.
  const nonce = random()
  google.initialize({ client_id: googleClient, auto_select: false, nonce, callback: ({ credential, state }) => {
    const current = activeButton
    if (!current?.button.isConnected || current.state !== state) return
    activeButton = undefined
    current.start(startSession('google', credential, nonce))
  } })
  return google
}

export async function renderGoogle(button: HTMLElement, start: StartLogin, onClick: () => void) {
  const google = await (googleReady ??= setupGoogle().catch(error => {
    googleReady = undefined
    throw error
  }))
  if (!button.isConnected || button.hasChildNodes()) return
  const state = random()
  activeButton = { button, state, start }
  google.renderButton(button, { theme: 'outline', type: 'standard', size: 'large', locale: 'ko',
    state, click_listener: onClick,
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
  if (error instanceof GoogleCallbackError) return 'Google 로그인이 취소되었거나 시간이 지났어요. 같은 탭에서 다시 시도해 주세요.'
  if (error instanceof LocalSetupError) return onPages
    ? '로그인 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
    : '로컬 서버에서 로그인 설정을 읽지 못했어요. 서버 상태를 확인해 주세요.'
  if (error instanceof ApiError && error.status === 401) return '인증을 확인하지 못했어요. 기기의 날짜와 시간이 맞는지 확인하고 다시 로그인해 주세요.'
  if (error instanceof ApiError && error.status === 403) return '등록된 소유자만 로그인할 수 있어요. 처음 등록한 Gmail 계정을 선택해 주세요.'
  if (error instanceof ApiError && error.status === 429) return '로그인 요청이 많아요. 잠시 후 다시 시도해 주세요.'
  if (error instanceof ApiError && error.status >= 500) return '동기화 서버가 응답하지 않아요. 잠시 후 다시 로그인해 주세요.'
  if (error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) return '단어장 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 로그인해 주세요.'
  if (error instanceof ApiError && error.status === 422) return '서버의 단어장 형식을 확인할 수 없어 동기화를 중단했어요.'
  return '로그인을 완료하지 못했어요. 연결과 계정을 확인한 뒤 다시 시도해 주세요.'
}
