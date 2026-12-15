const origins = ['http://127.0.0.1:5173', 'http://localhost:5173']
export const onPages = location.origin === 'https://vocanote.pages.dev'
export const canConnect = location.pathname === '/' && (onPages ||
  (origins.includes(location.origin) && !new URLSearchParams(location.search).has('offline')))
export const callback = location.origin + '/'

export class LocalSetupError extends Error {}
async function readSettings() {
  if (!canConnect) throw new LocalSetupError()
  const response = await fetch(onPages ? '/signin.json' : '/_local/login', {
    mode: 'same-origin', redirect: 'error', credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', headers: onPages ? undefined : { 'X-VocaNote-Local': '1' },
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new LocalSetupError()
  const { apiId, emailClient, googleClient, region } = await response.json()
  if (!/^[a-z0-9]{10}$/.test(apiId) || !/^[a-z0-9]{10,64}$/.test(emailClient) ||
      !/^[a-z]{2}-[a-z]{3,14}-[1-9]$/.test(region) ||
      !/^[0-9]+-[\w-]{4,128}\.apps\.googleusercontent\.com$/.test(googleClient)) throw new LocalSetupError()
  return {
    authServer: 'https://vocanote-' + apiId + '.auth.' + region + '.amazoncognito.com',
    endpoint: 'https://' + apiId + '.execute-api.' + region + '.amazonaws.com/library/',
    googleClient, emailClient,
  }
}

// Retain the public client configuration only in the current tab, never in browser storage.
let pending: ReturnType<typeof readSettings> | undefined
export function connection() {
  return pending ??= readSettings().catch(() => {
    pending = undefined
    throw new LocalSetupError()
  })
}
