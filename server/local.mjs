import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { publicSettings } from '../tools/local-login.mjs'
import { createMembers, googleVerifier } from './members.mjs'
import { sessionRequest } from './session.mjs'
import { localOwnerLibrary } from './owner.mjs'

export function sqliteStore(path) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, tag TEXT NOT NULL, data TEXT NOT NULL)')
  const select = db.prepare('SELECT tag,data FROM accounts WHERE id = ?')
  const all = db.prepare("SELECT json_remove(data, '$.data', '$.salt', '$.hash', '$.sessions') AS profile FROM accounts")
  const insert = db.prepare('INSERT OR IGNORE INTO accounts(id,tag,data) VALUES(?,?,?)')
  const update = db.prepare('UPDATE accounts SET tag=?, data=? WHERE id=? AND tag=?')
  return {
    get(id) {
      const row = select.get(id)
      return row && { ...JSON.parse(row.data), tag:row.tag }
    },
    list() { return all.all().map(row => JSON.parse(row.profile)) },
    put(account, previous) {
      const { tag, ...values } = account
      const data = JSON.stringify(values)
      return (previous ? update.run(randomUUID(),data,values.id,previous)
        : insert.run(values.id,randomUUID(),data)).changes === 1
    },
    close: () => db.close(),
  }
}

export function memberMiddleware(service) {
  return async function handle(req, res, next) {
    if (!req.url?.startsWith('/_local/members/')) return next()
    const path = req.url.slice('/_local/members/'.length)
    const send = (status, body, cookie) => {
      if (cookie) res.setHeader('Set-Cookie', cookie)
      res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'private, no-store',
        'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff' })
      res.end(body === undefined ? undefined : JSON.stringify(body))
    }
    const host = req.headers.host
    if (!['localhost:5173','127.0.0.1:5173'].includes(host) ||
        !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        req.headers['sec-fetch-site'] !== 'same-origin' ||
        (req.headers.origin && req.headers.origin !== 'http://' + host)) return send(403)
    if (req.method !== 'GET' && (req.headers.origin !== 'http://' + host ||
        req.headers['content-type']?.split(';')[0] !== 'application/json')) return send(403)
    const limit = path === 'library' ? 5_001_000 : 4096
    try {
      const parts = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > limit) return send(413)
        parts.push(chunk)
      }
      const input = size ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}
      const reply = await sessionRequest(service, { path, method:req.method, input,
        authorization:req.headers.authorization, cookie:req.headers.cookie,
        reference:req.headers['x-vocanote-session'], match:req.headers['if-none-match'] }, false)
      send(reply.status, reply.body, reply.cookie)
    } catch (e) { send(e instanceof SyntaxError ? 400 : 503) }
  }
}

export function localMembers(root) {
  const privateDir = resolve(root,'..','VocaNote-private')
  let service, store
  const middleware = memberMiddleware(request => {
    if (!service) {
      const admin = readFileSync(resolve(privateDir,'members','owner.txt'),'utf8').trim().toLowerCase()
      if (!admin || !admin.includes('@')) throw Error('Missing membership settings')
      const { googleClient, apiId, region } = publicSettings(readFileSync(resolve(privateDir,'aws','VocaNote-connection.json'),'utf8'))
      mkdirSync(resolve(privateDir,'members'),{recursive:true})
      store = sqliteStore(resolve(privateDir,'members','development.sqlite'))
      const ownerLibrary = localOwnerLibrary('https://' + apiId + '.execute-api.' + region + '.amazonaws.com/')
      service = createMembers({store, owner:admin, verifyGoogle:googleVerifier(googleClient), ownerLibrary})
    }
    return service(request)
  })
  return {middleware, close: () => store?.close()}
}
