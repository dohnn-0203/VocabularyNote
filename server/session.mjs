// Run only at the same-origin HTTP boundary. The browser never receives a readable bearer.
const sessionPattern = /^[0-9a-f]{64}\.[0-9a-f]{64}$/
const lifetime = 10 * 60 * 60
const denied = () => ({status:401,body:{error:'invalid'}})
const cookieName = secure => secure ? '__Host-vocanote' : 'vocanote-dev'
function cookieHeader(secure, value, seconds) {
  const scope = secure ? 'Path=/; Secure' : 'Path=/_local/members/'
  return cookieName(secure) + '=' + value + '; ' + scope + '; HttpOnly; SameSite=Strict; Max-Age=' + seconds
}

export async function sessionRequest(service, request, secure = true) {
  const {path, method, input, cookie, reference, authorization, match, ip} = request
  const login = path === 'google' || path === 'password'
  const prefix = cookieName(secure) + '='
  const stored = cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(prefix))?.slice(prefix.length)
  const [ref, credential] = (stored || '').split(':')
  // A stale tab must never read or overwrite another user's notebook after account switching.
  if (!login && (!ref || ref !== reference || !sessionPattern.test(credential))) return denied()
  const bearer = login ? (path === 'google' ? /^Bearer (\S+)$/.exec(authorization || '')?.[1] : undefined) : credential
  const reply = await service({path,method,input,bearer,match,ip})
  if (login && reply.status === 200 && ['active','admin'].includes(reply.body?.state)) {
    const {session,expires,state,provider,label} = reply.body
    if (!sessionPattern.test(session) || !Number.isFinite(expires) || expires <= Date.now() ||
        provider !== path || method !== 'POST') return {status:503, body:{error:'unavailable'}}
    const seconds = Math.min(lifetime,Math.ceil((expires-Date.now())/1000))
    const reference = crypto.randomUUID()
    return { status:200, body:{state,provider,label,expires,reference},
      cookie:cookieHeader(secure,reference+':'+session,seconds) }
  }
  if (path === 'logout' && method === 'POST') return {...reply,cookie:cookieHeader(secure,'',0)}
  return reply
}
