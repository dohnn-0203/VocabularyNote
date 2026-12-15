import { parseLibrary } from '../model.ts'
import type { Library } from '../model.ts'

export type Version = string | null
export type Remote = { revision: Version, library: Library | null, offline?: boolean }
export type Provider = 'email' | 'google' | 'password'
export type Phase = 'saved' | 'pending' | 'saving' | 'offline' | 'conflict' | 'expired' | 'full' | 'invalid'
type Snapshot = { library: Library, dirty: boolean, phase: Phase }
export interface StorageApi {
  fetchLibrary: (revision?: Version) => Promise<Remote | undefined>
  save: (revision: Version, library: Library) => Promise<string>
}
export class ApiError extends Error {
  status: number
  constructor(status: number) { super('HTTP ' + status); this.status = status }
}
const isVersion = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

export function connect(url: string, token: string | {reference:string}, onRevoke?: () => void): StorageApi {
  async function request(method: 'GET' | 'PUT', revision?: Version, library?: Library) {
    const headers: Record<string, string> = typeof token === 'string'
      ? { Authorization: 'Bearer ' + token } : { 'X-VocaNote-Session':token.reference }
    if (method === 'GET' && revision) headers['If-None-Match'] = '"' + revision + '"'
    if (method === 'PUT') headers['Content-Type'] = 'application/json'
    const response = await fetch(url, {
      method, headers, credentials: typeof token === 'string' ? 'omit' : 'same-origin', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(18000),
      body: method === 'PUT' ? JSON.stringify({ revision, library }) : undefined,
    })
    if (response.status === 401 || response.status === 403) onRevoke?.()
    if (!response.ok) throw new ApiError(response.status)
    return response.status === 204 ? undefined : await response.json()
  }
  return {
    async fetchLibrary(revision) {
      const data = await request('GET', revision)
      if (data === undefined && revision) return
      const state = data?.offline === true ? { offline:true } : {}
      if (data?.revision === null && data.library === null) return { revision: null, library: null, ...state }
      if (!isVersion(data?.revision)) throw new ApiError(422)
      try { return { revision: data.revision, library: parseLibrary(JSON.stringify(data.library)), ...state } }
      catch { throw new ApiError(422) }
    },
    async save(revision, library) {
      const data = await request('PUT', revision, library)
      if (!isVersion(data?.revision)) throw new ApiError(422)
      return data.revision
    },
  }
}

// One request at a time. An edit during a PUT must be saved against the returned version.
export class LibrarySync {
  private api: StorageApi
  private revision: Version
  private view: Snapshot
  private running?: Promise<void>
  private listeners = new Set<() => void>()
  constructor(api: StorageApi, library: Library, revision: Version, offline = false) {
    this.api = api
    this.revision = revision
    this.view = { library, phase: offline ? 'offline' : 'saved', dirty: false }
  }
  snapshot = () => this.view
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(update: Partial<Snapshot>) {
    this.view = { ...this.view, ...update }
    this.listeners.forEach(fn => fn())
  }
  change = (update: Library | ((prev: Library) => Library)) => {
    const library = typeof update === 'function' ? update(this.view.library) : update
    const phase = this.view.phase
    this.publish({ library, dirty: true,
      phase: ['conflict', 'invalid', 'expired'].includes(phase) ? phase : 'pending' })
  }
  private fail(error: unknown) {
    const status = error instanceof ApiError ? error.status : 0
    this.publish({ phase: status === 409 ? 'conflict' : status === 401 || status === 403 ? 'expired'
      : status === 413 ? 'full' : status === 400 || status === 422 ? 'invalid' : 'offline' })
  }
  run(resolve?: 'use-cloud' | 'use-device'): Promise<void> {
    if (this.running) return this.running
    if (this.view.phase === 'expired' || (this.view.phase === 'conflict' && !resolve)) return Promise.resolve()
    this.running = this.transfer(resolve).finally(() => { this.running = undefined })
    return this.running
  }
  private async transfer(resolve?: 'use-cloud' | 'use-device') {
    const initial = this.view.library
    try {
      if (!this.view.dirty || resolve) {
        const remote = await this.api.fetchLibrary(resolve ? undefined : this.revision)
        if (remote?.offline) { this.publish({ phase:'offline' }); return }
        if (remote && remote.revision !== this.revision) {
          if (!remote.library) throw new ApiError(422)
          if (initial !== this.view.library || (this.view.dirty && !resolve)) {
            this.publish({ phase: 'conflict' })
            return
          }
          this.revision = remote.revision
          if (resolve !== 'use-device') {
            this.publish({ library: remote.library, dirty: false, phase: 'saved' })
            return
          }
        }
        if (!this.view.dirty) { this.publish({ phase: 'saved' }); return }
      }
      const submitted = this.view.library
      this.publish({ phase: 'saving' })
      this.revision = await this.api.save(this.revision, submitted)
      const dirty = submitted !== this.view.library
      this.publish({ dirty, phase: dirty ? 'pending' : 'saved' })
    } catch (error) { this.fail(error) }
  }
}
