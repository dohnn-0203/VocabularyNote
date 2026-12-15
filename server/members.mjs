import { createHash, createPublicKey, randomBytes, scrypt, timingSafeEqual, verify } from 'node:crypto'
import { promisify } from 'node:util'
import { gzipSync, gunzipSync } from 'node:zlib'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = value => createHash('sha256').update(value).digest('hex')
const result = (status, body) => ({ status, body })
const fail = (status, error) => result(status, { error })
const invalid = () => fail(401, 'invalid')
const maxBytes = 5_000_000
const tag = /^[a-f0-9]{64}$/
const sessionMs = 3600_000

// Only download signing keys from Google's fixed endpoint. Never follow a URL from a token.
export function googleVerifier(client, fetchKeys = fetch) {
  let keys = [], until = 0, loading
  async function refresh() {
    const response = await fetchKeys('https://www.googleapis.com/oauth2/v3/certs', {
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw Error('Verification unavailable')
    const data = await response.json()
    keys = data.keys.filter(k => k.kty === 'RSA' && k.alg === 'RS256' && k.use === 'sig')
    const age = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control'))?.[1] || 300)
    until = Date.now() + Math.min(age, 3600) * 1000
  }
  return async token => {
    if (!client || typeof token !== 'string' || token.length > 8192) return null
    const parts = token.split('.')
    if (parts.length !== 3 || !parts.every(part => /^[\w-]+$/.test(part))) return null
    let head, claims
    try { [head, claims] = parts.slice(0, 2).map(part => JSON.parse(Buffer.from(part,'base64url'))) }
    catch { return null }
    if (head?.alg !== 'RS256' || typeof head.kid !== 'string' || !claims?.sub) return null
    if (Date.now() >= until) await (loading ??= refresh().finally(() => { loading = undefined }))
    const jwk = keys.find(k => k.kid === head.kid)
    if (!jwk || !verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]),
      createPublicKey({ key: jwk, format:'jwk' }), Buffer.from(parts[2],'base64url'))) return null
    const now = Date.now() / 1000
    if (!['https://accounts.google.com','accounts.google.com'].includes(claims.iss) ||
        claims.aud !== client || (claims.azp && claims.azp !== client) ||
        !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) ||
        claims.iat > now + 60 || typeof claims.sub !== 'string' ||
        !claims.email || typeof claims.email !== 'string' || claims.email_verified !== true) return null
    return { sub: claims.sub, email: claims.email.toLowerCase(), expires: claims.exp * 1000 }
  }
}

export function publicMember(row) {
  const { id, label, kind, state, changed, transition } = row
  return { id, label, kind, state, changed, transition }
}

async function passwordHash(password, salt) {
  const bytes = await derive(password, salt, 64, { N:32768, r:8, p:3, maxmem:64 * 1024 * 1024 })
  return bytes.toString('hex')
}

export function createMembers({ store, owner, verifyGoogle, clock = Date.now }) {
  const attempts = new Map()
  let hashing = 0
  function limited(key, limit) {
    const now = clock()
    if (attempts.size > 1024) {
      for (const [k,v] of attempts) if (now >= v.until) attempts.delete(k)
      if (attempts.size > 4096) return true
    }
    const last = attempts.get(key)
    if (last && last.until > now) return ++last.count > limit
    attempts.set(key, {count:1, until:now + 60_000})
    return false
  }

  async function authenticate(path, input, bearer, ip) {
    if (!['signup','login'].includes(input.intent)) return fail(400,'input')
    const signup = input.intent === 'signup'
    if (limited('auth:' + ip, 30)) return fail(429,'slow')
    let id, label, credentials, existing, expires = clock() + sessionMs
    if (path === 'google') {
      const identity = await verifyGoogle(bearer)
      if (!identity) return invalid()
      if (owner && identity.email === owner) return result(200, {state:'admin'})
      id = digest('google:' + identity.sub)
      label = identity.email
      expires = Math.min(expires,identity.expires)
      existing = await store.get(id)
    } else {
      const { username, password } = input
      if (typeof username !== 'string' || !/^[a-zA-Z0-9가-힣][a-zA-Z0-9가-힣._-]{2,23}$/.test(username) ||
          typeof password !== 'string' || password.length < 12 || password.length > 128 ||
          !password.trim()) return fail(400,'input')
      label = username.toLowerCase()
      if (['admin','administrator','owner','관리자','어드민'].includes(label)) return fail(400,'reserved')
      id = digest('password:' + label)
      if (limited('user:' + id, 10)) return fail(429,'slow')
      existing = await store.get(id)
      if (hashing >= 3) return fail(429,'slow')
      const salt = existing?.salt ?? random()
      let hash
      hashing++
      try { hash = await passwordHash(password, salt) } finally { hashing-- }
      if (existing && !timingSafeEqual(Buffer.from(hash,'hex'), Buffer.from(existing.hash,'hex'))) {
        return signup ? fail(409,'taken') : invalid()
      }
      if (!existing && !signup) return invalid()
      credentials = { salt, hash }
    }

    if (!existing || existing.state === 'guest') {
      if (!signup) return result(200,{state:'guest'})
      const user = { ...existing, ...credentials, id, label, kind:path, state:'pending',
        changed:clock(), transition:random(), sessions:[] }
      if (!await store.put(user, existing?.tag)) return fail(409,'changed')
      return result(200,{state:'pending'})
    }
    if (existing.state === 'pending') return result(200,{state:'pending'})
    if (existing.state !== 'active') return invalid()
    if (signup) return fail(409,'registered')
    const secret = random()
    const sessions = existing.sessions.filter(s => s.expires > clock()).slice(-4)
    sessions.push({ hash:digest(secret), expires })
    if (!await store.put({...existing, sessions, label},existing.tag)) return fail(409,'changed')
    return result(200, {state:'active', label, expires, session:id + '.' + secret})
  }

  async function manage(method, input, bearer) {
    const identity = await verifyGoogle(bearer)
    if (!identity || !owner || identity.email !== owner) return fail(403,'forbidden')
    if (method === 'GET') {
      const rows = await store.list()
      return result(200, { members:rows.filter(r => ['active','pending'].includes(r.state))
        .map(publicMember).sort((a,b) => b.changed - a.changed) })
    }
    const { action, id, transition } = input
    if (method !== 'POST' || typeof id !== 'string' || !tag.test(id) ||
        !['approve','reject','remove'].includes(action)) return fail(400,'input')
    const row = await store.get(id)
    if (!row || row.transition !== transition ||
        row.state !== (action === 'remove' ? 'active' : 'pending')) return fail(409,'changed')
    // Changing membership invalidates every session, including sessions from a previous approval.
    const user = { ...row, state:action === 'approve' ? 'active' : 'guest',
      transition:random(), changed:clock(), sessions:[] }
    if (!await store.put(user,row.tag)) return fail(409,'changed')
    return result(200,publicMember(user))
  }

  async function member(path, method, bearer, input, match) {
    if (typeof bearer !== 'string' || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(bearer)) return invalid()
    const [id,secret] = bearer.split('.')
    const row = await store.get(id)
    const hash = digest(secret)
    if (!row || row.state !== 'active' ||
        !row.sessions.some(s => s.hash === hash && s.expires > clock())) return fail(403,'revoked')
    if (path === 'status' && method === 'GET') return result(204)
    if (path === 'logout' && method === 'POST') {
      const sessions = row.sessions.filter(s => s.hash !== hash)
      if (!await store.put({...row,sessions}, row.tag)) return fail(409,'changed')
      return result(204)
    }
    if (path !== 'library') return fail(404,'missing')
    if (method === 'GET') {
      if (!row.revision) return result(200,{revision:null, library:null})
      if (match === '"' + row.revision + '"') return result(204)
      return result(200,{revision:row.revision, library:JSON.parse(gunzipSync(Buffer.from(row.data,'base64'),
        {maxOutputLength:maxBytes}).toString('utf8'))})
    }
    if (method !== 'PUT') return fail(405,'method')
    const { library, revision:old } = input
    if (library?.version !== 1 || !Array.isArray(library.words) || !Array.isArray(library.books) ||
        !library.books.length || !library.days || typeof library.days !== 'object' ||
        (old !== null && (typeof old !== 'string' || !tag.test(old)))) return fail(400,'input')
    const raw = JSON.stringify(library)
    if (Buffer.byteLength(raw) > maxBytes) return fail(413,'full')
    const revision = digest(raw)
    if (row.revision === revision) return result(200,{revision})
    if ((row.revision ?? null) !== old) return fail(409,'changed')
    const data = gzipSync(raw).toString('base64')
    if (data.length > 380000) return fail(413,'full')
    // Membership and notebook share a version. A concurrent revocation always defeats a stale write.
    if (!await store.put({...row,data,revision},row.tag)) return fail(409,'changed')
    return result(200,{revision})
  }

  return async ({path, method, bearer = '', input = {}, ip = 'local', match}) => {
    try {
      if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(400,'input')
      if (path === 'admin') return await manage(method,input,bearer)
      if (path === 'google' || path === 'password') {
        if (method !== 'POST') return fail(405,'method')
        return await authenticate(path,input,bearer,ip)
      }
      return await member(path,method,bearer,input,match)
    } catch {
      // Authentication material and database details must never be echoed or logged.
      return fail(503,'unavailable')
    }
  }
}
