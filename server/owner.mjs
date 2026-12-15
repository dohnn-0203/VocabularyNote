// Keep local test accounts separate, but continue using the owner's existing remote notebook.
export function localOwnerLibrary(endpoint, transport = fetch) {
  const sessions = new Map()
  async function call(route, bearer, method, input, match) {
    const headers = {Authorization:'Bearer '+bearer}
    if (match) headers['If-None-Match'] = match
    if (input) headers['Content-Type'] = 'application/json'
    const res = await transport(new URL(route,endpoint).href, {method, headers, redirect:'error',
      credentials:'omit', signal:AbortSignal.timeout(14000), body:input && JSON.stringify(input)})
    return {status:res.status,body:res.status === 204 ? undefined : await res.json().catch(()=>null)}
  }
  function drop(hash) {
    clearTimeout(sessions.get(hash)?.timer)
    sessions.delete(hash)
  }
  return {
    has:hash=>sessions.has(hash),
    async open(hash, proof, expires) {
      const {body,status} = await call('members/google',proof,'POST',{intent:'login'})
      if (status !== 200 || body?.state !== 'admin') throw Error('Owner login unavailable')
      // Before the next server rollout, the original owner API accepts only the short-lived proof.
      const timer = setTimeout(()=>drop(hash),Math.max(0,expires-Date.now()))
      timer.unref?.()
      sessions.set(hash,{timer, auth:body.session || proof, legacy:!body.session})
    },
    async logout(hash) {
      const current = sessions.get(hash)
      drop(hash)
      if (current && !current.legacy) {
        await call('members/logout',current.auth,'POST',{}).catch(()=>{})
      }
    },
    async request({method,input,match,hash}) {
      const current = sessions.get(hash)
      const offline = {status:503,body:{error:'unavailable'}}
      if (!current || !['GET','PUT'].includes(method)) return offline
      const route = current.legacy ? 'library/google' : 'members/library'
      const reply = current.auth && await call(route,current.auth,method,method==='PUT' ? input : undefined,match)
      if (sessions.get(hash) !== current) return {status:401,body:{error:'expired'}}
      if (current.legacy && (!reply || [401,403].includes(reply.status))) {
        current.auth = undefined
        // Don't invalidate an active local session or claim a write succeeded while cloud auth is unavailable.
        if (method==='GET' && !match && current.snapshot) {
          return {status:200,body:{...current.snapshot,offline:true}}
        }
        return offline
      }
      if (reply.status === 200 && current.legacy) {
        current.snapshot = method==='GET' ? reply.body : {revision:reply.body.revision,library:input.library}
      }
      return reply
    },
  }
}
