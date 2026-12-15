import { sessionRequest } from './session.mjs'

const prefix = '/api/members/'
const routes = {google:'POST',password:'POST',status:'GET',session:'GET',logout:'POST',
  library:'GET PUT',admin:'GET POST'}

function respond(status, body, cookie) {
  const headers = new Headers({'Content-Type':'application/json','Cache-Control':'private, no-store',
    'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'})
  if (cookie) headers.set('Set-Cookie',cookie)
  return new Response(body === undefined || status === 204 ? null : JSON.stringify(body),{status,headers})
}

// The release builder sets the API origin from the same public settings used by the client.
export function memberGateway(endpoint, transport = fetch) {
  return {
    async fetch(req,env) {
      const url = new URL(req.url)
      if (!url.pathname.startsWith(prefix)) return env.ASSETS.fetch(req)
      const path = url.pathname.slice(prefix.length)
      const {headers,method} = req
      if (url.origin !== 'https://vocanote.pages.dev' || headers.get('sec-fetch-site') !== 'same-origin' ||
          (headers.has('origin') && headers.get('origin') !== url.origin)) return respond(403)
      if (!Object.hasOwn(routes,path) || !routes[path].split(' ').includes(method)) return respond(405)
      if (method !== 'GET' && (headers.get('origin') !== url.origin ||
          headers.get('content-type')?.split(';')[0] !== 'application/json')) return respond(403)
      const limit = path === 'library' ? 5001000 : 4096
      if (Number(headers.get('content-length')) > limit) return respond(413)
      try {
        const raw = await req.text()
        if (raw.length > limit) return respond(413)
        const input = raw ? JSON.parse(raw) : {}
        const service = async ({bearer,match}) => {
          const outgoing = new Headers()
          if (bearer) outgoing.set('Authorization','Bearer '+bearer)
          if (match) outgoing.set('If-None-Match',match)
          if (method !== 'GET') outgoing.set('Content-Type','application/json')
          // Earlier Pages runtimes reject redirect:'error' before making the request.
          // Never follow an upstream redirect or pass its response through to the browser.
          const res = await transport(endpoint+path,{method,headers:outgoing,redirect:'manual',
            body:method==='GET' ? undefined : raw, signal:AbortSignal.timeout(16000)})
          if (res.status >= 300 && res.status < 400) return {status:502,body:{error:'unavailable'}}
          return {status:res.status,body:res.status === 204 ? undefined : await res.json()}
        }
        const result = await sessionRequest(service,{path,method,input,authorization:headers.get('authorization'),
          cookie:headers.get('cookie'),reference:headers.get('x-vocanote-session'),match:headers.get('if-none-match')})
        return respond(result.status,result.body,result.cookie)
      } catch { return respond(503,{error:'unavailable'}) }
    },
  }
}
