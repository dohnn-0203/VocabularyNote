import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Only public routing identifiers for this device. Never expose arbitrary fields or paths.
export function publicSettings(raw) {
  if (raw.length > 1024) throw new Error()
  const obj = JSON.parse(raw)
  const { apiId, emailClient, googleClient, region } = obj
  if (Object.keys(obj).length !== 4 ||
      ![apiId, emailClient, googleClient, region].every(v => typeof v === 'string') ||
      !/^[a-z0-9]{10}$/.test(apiId) || !/^[a-z0-9]{10,64}$/.test(emailClient) ||
      !/^[a-z]{2}-[a-z]{3,14}-[1-9]$/.test(region) ||
      !/^[0-9]+-[\w-]{4,128}\.apps\.googleusercontent\.com$/.test(googleClient)) throw new Error()
  return { region, apiId, emailClient, googleClient }
}

export function localLogin(root) {
  const path = resolve(root, '..', 'VocaNote-private', 'aws', 'VocaNote-connection.json')
  return function loginSettings(req, res, next) {
    // Leave offline storage and OAuth callback parameters on their original origin.
    if (req.method === 'GET' && req.url === '/' && req.headers.host === '127.0.0.1:5173' &&
        req.headers['sec-fetch-mode'] === 'navigate') {
      res.writeHead(302, { Location: 'http://localhost:5173/', 'Cache-Control': 'no-store' }).end()
      return
    }
    if (req.url !== '/_local/login') return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const host = req.headers.host
    if (req.method !== 'GET' || !['localhost:5173','127.0.0.1:5173'].includes(host) ||
        !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        req.headers['sec-fetch-site'] !== 'same-origin' ||
        (req.headers.origin && req.headers.origin !== 'http://' + host) ||
        req.headers['x-vocanote-local'] !== '1') {
      res.writeHead(403).end()
      return
    }
    try {
      const data = publicSettings(readFileSync(path, 'utf8'))
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    } catch {
      res.writeHead(503).end()
    }
  }
}
