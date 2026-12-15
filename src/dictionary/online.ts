import { isEnglish, parseResponse, type Extra } from './lookup.ts'

const hour = 3_600_000
const usageKey = 'vocanote.dictionary.usage.v1'
export const hourlyLimit = 900 // Leave headroom under the provider's shared 1,000/IP limit.
type State = 'ok' | 'missing' | 'limited' | 'offline' | 'blocked'
export type Result = { state: State, extra?: Extra }

function readBudget() {
  const raw = localStorage.getItem(usageKey)
  if (raw === null) return { times: [] as number[], until: 0 }
  const { times, until } = JSON.parse(raw)
  if (!Array.isArray(times) || !times.every(Number.isSafeInteger) || !Number.isSafeInteger(until)) throw Error()
  return { times: times.filter(t => t > Date.now() - hour), until: until as number }
}

async function budget(pauseUntil = 0): Promise<State> {
  function update(): State {
    const usage = readBudget()
    if (pauseUntil) usage.until = Math.max(usage.until, pauseUntil)
    else {
      if (usage.until > Date.now() || usage.times.length >= hourlyLimit) return 'limited'
      usage.times.push(Date.now())
    }
    localStorage.setItem(usageKey, JSON.stringify(usage))
    return 'ok'
  }
  try {
    return navigator.locks ? await navigator.locks.request(usageKey, update) : update()
  } catch {
    return 'blocked'
  }
}

// The only online source is anonymous. No credentials, redirects, retries or paid fallback.
async function request(word: string): Promise<Result> {
  if (!isEnglish(word) || navigator.onLine === false || location.protocol === 'file:' ||
      new URLSearchParams(location.search).has('offline')) return { state: 'offline' }
  const state = await budget()
  if (state !== 'ok') return { state }
  try {
    const url = 'https://freedictionaryapi.com/api/v1/entries/en/' + encodeURIComponent(word) + '?translations=true'
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(7500),
    })
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After')
      const date = Number(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry ?? '')
      await budget(Math.max(Date.now() + hour, Number.isSafeInteger(date) ? date : 0))
      return { state: 'limited' }
    }
    if (response.status === 404) return { state: 'missing' }
    if (!response.ok) return { state: 'offline' }
    const extra = parseResponse(await response.json(), word)
    return extra.english.length || extra.senses.length ? { state: 'ok', extra } : { state: 'missing' }
  } catch {
    return { state: 'offline' }
  }
}

const cache = new Map<string, Promise<Result>>()
export function lookupOnline(word: string) {
  const pending = cache.get(word)
  if (pending) return pending
  const response = request(word).then(result => {
    if (result.state !== 'ok' && result.state !== 'missing') cache.delete(word)
    return result
  })
  if (cache.size >= 48) cache.delete(cache.keys().next().value!)
  cache.set(word, response)
  return response
}
export function forgetLookups() { cache.clear() }
