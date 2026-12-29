/** Signing in on the page of the tool itself, so no key has to be made and pasted. */
import { onThisComputer, perWorkspace } from './scope.ts'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { say } from './agents/shared.ts'
import { executable, githubCli, LINEAR_API, LINEAR_CLIENT, PORT } from './config.ts'
import { stopTool } from './process-tree.ts'
import { bus } from './db.ts'
import { drop, keep, secret } from './vault.ts'

const changed = (what: string) => bus.emit('change', { what })

// GitHub: gh signs in and keeps the token. The factory only passes on the code gh shows.
const DEVICE = 'https://github.com/login/device'
let waiting: { code: string; stop: () => void } | null = null, lastError = ''

export interface Github { state: 'ready' | 'missing' | 'signed-out' | 'waiting'; user?: string; code?: string; url?: string; error?: string }
export async function github(): Promise<Github> {
  const gh = githubCli()
  if (!gh) return { state: 'missing' }
  if (waiting) return { state: 'waiting', code: waiting.code, url: DEVICE }
  if (!(await say(gh, ['auth', 'token', '--hostname', 'github.com'])).ok) return { state: 'signed-out', ...(lastError && { error: lastError }) }
  const user = /account (\S+)/.exec((await say(gh, ['auth', 'status', '--active', '--hostname', 'github.com'])).out)?.[1]
  return { state: 'ready', ...(user && { user }) }
}
/** Starts the sign-in of gh and answers as soon as it has shown its code. */
export async function signInGithub(): Promise<Github> {
  const now = await github()
  if (now.state !== 'signed-out') return now
  lastError = ''
  await new Promise<void>((resolve, reject) => {
    const p = spawn(...executable(githubCli()!, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--skip-ssh-key']), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GH_PROMPT_DISABLED: '1' } })
    // The code is good for 15 minutes.
    const stop = () => stopTool(p)
    const late = setTimeout(stop, 15 * 60_000), silent = setTimeout(stop, 20_000)
    let said = ''
    const read = (d: Buffer) => {
      said += d
      const code = /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(said)?.[0]
      if (code && !waiting) { clearTimeout(silent); waiting = { code, stop }; resolve() }
    }
    p.stdout.on('data', read); p.stderr.on('data', read)
    const end = (ok: boolean, why: string) => {
      clearTimeout(late); clearTimeout(silent)
      const shown = !!waiting; waiting = null
      if (!ok) lastError = shown ? 'The sign-in was not finished. Try again.' : `gh could not start the sign-in${why ? `: ${why}` : ''}`
      if (shown) changed('github')
      else if (ok) resolve()
      else reject(new Error(lastError))
    }
    p.on('error', e => end(false, e.message))
    p.on('close', code => end(code === 0, said.trim().split('\n')[0].slice(0, 200)))
  })
  changed('github')
  return github()
}
export function cancelGithub() { waiting?.stop() }

// Linear: OAuth with PKCE, which needs no secret. The client ID only names the app, so it may be public.
const SERVICE = 'wurstcase-linear', MARK = 'oauth.', TEN_MINUTES = 600_000
interface Tokens { client: string; access: string; refresh: string; until: number }
/** Linear only returns to addresses that were entered when the app was made there. */
export const CALLBACK = `http://localhost:${PORT}/oauth/linear`
/** Opens Linear's form for a new app with everything filled in. */
export const NEW_APP = `https://linear.app/settings/api/applications/new?${new URLSearchParams([['distribution', 'public'], ['display.description', 'Sends findings from Wurstcase to your issues, and brings requests back.'], ['developer.name', 'Wurstcase'], ['oauth.client_name', 'Wurstcase'], ['oauth.client_uri', 'https://github.com/zigamrzlikar/wurstcase'], ['oauth.redirect_uris', CALLBACK], ['oauth.grant_types', 'authorization_code'], ['webhook.enabled', 'false']])}`

const pack = (t: Tokens) => MARK + Buffer.from(JSON.stringify(t)).toString('base64url')
const unpack = (v: string): Tokens | null => v.startsWith(MARK) ? JSON.parse(Buffer.from(v.slice(MARK.length), 'base64url').toString()) : null

/** What is kept: a personal key as you pasted it, or the tokens of a sign-in. */
const mine = perWorkspace(() => ({ key: onThisComputer() ? process.env.FACTORY_LINEAR_KEY : undefined as string | null | undefined, renewing: null as Promise<string> | null, started: null as { state: string; verifier: string; client: string; at: number } | null }))
/** Another process may have changed it, except on your own computer, where there is only one. */
export async function kept(): Promise<string | null> { const m = mine(); return m.key === undefined || !onThisComputer() ? m.key = await secret(SERVICE) : m.key }
export async function storeLinear(value: string) { await keep(SERVICE, value); mine().key = value }

async function askLinear(path: 'token' | 'revoke', form: Record<string, string>): Promise<{ ok: boolean; status: number; body: any }> {
  const r = await fetch(new URL(`/oauth/${path}`, LINEAR_API), { method: 'POST', body: new URLSearchParams(form), redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error('Linear could not be reached') })
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) }
}
const tokens = (client: string, b: any): Tokens => {
  if (!b?.access_token || !b.refresh_token) throw new Error('Linear did not send a complete sign-in')
  return { client, access: b.access_token, refresh: b.refresh_token, until: Date.now() + (Number(b.expires_in) || 3600) * 1000 }
}

async function renew(old: Tokens): Promise<string> {
  const before = await kept(), { ok, status, body } = await askLinear('token', { grant_type: 'refresh_token', refresh_token: old.refresh, client_id: old.client })
  if (!ok) throw new Error(status === 400 || status === 401 ? 'The Linear sign-in has ended. Sign in again in Settings.' : `Linear could not renew the sign-in (${status})`)
  const next = tokens(old.client, body)
  // You may have disconnected in the meantime.
  if (await kept() === before) await storeLinear(pack(next))
  return `Bearer ${next.access}`
}
/** The authorization header for Linear, renewed when it is about to run out. Every renewal replaces the last one, so only one runs at a time. */
export async function linearAuth(): Promise<string | null> {
  const v = await kept(), t = v && unpack(v)
  if (!t) return v || null
  if (t.until - Date.now() > 300_000) return `Bearer ${t.access}`
  const m = mine()
  return m.renewing ??= renew(t).finally(() => { m.renewing = null })
}

/** Where to send the browser. Without an app of its own the factory needs the client ID of yours. */
export function startLinear(own = ''): { url: string } {
  const client = own.trim() || LINEAR_CLIENT
  if (!/^[\w-]{8,100}$/.test(client)) throw new Error('That does not look like a client ID')
  const verifier = randomBytes(32).toString('base64url'), state = randomBytes(16).toString('base64url')
  mine().started = { state, verifier, client, at: Date.now() }
  return { url: `https://linear.app/oauth/authorize?${new URLSearchParams({ client_id: client, redirect_uri: CALLBACK, response_type: 'code', scope: 'read,write', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'consent' })}` }
}
/** Linear sends the browser back here. Only an answer to the sign-in that was started last counts, and only once. */
export async function finishLinear(q: URLSearchParams): Promise<void> {
  const s = mine().started
  if (!s || q.get('state') !== s.state || Date.now() - s.at > TEN_MINUTES) throw new Error('This sign-in is no longer valid. Start it again in Settings.')
  mine().started = null
  const code = q.get('code')
  if (!code) throw new Error(q.get('error') === 'access_denied' ? 'You did not allow the sign-in, so nothing was connected.' : 'Linear did not finish the sign-in. Start it again in Settings.')
  const { ok, body } = await askLinear('token', { grant_type: 'authorization_code', code, redirect_uri: CALLBACK, client_id: s.client, code_verifier: s.verifier })
  if (!ok) throw new Error(`Linear did not accept the sign-in${body?.error_description ? `: ${String(body.error_description).slice(0, 200)}` : ''}`)
  await storeLinear(pack(tokens(s.client, body)))
  changed('linear')
}
export async function dropLinear() {
  const v = await kept(), t = v && unpack(v)
  await drop(SERVICE); mine().key = null
  // Also ends it at Linear. If that fails it runs out by itself.
  if (t) await askLinear('revoke', { token: t.refresh, token_type_hint: 'refresh_token' }).catch(() => {})
}
export const signedIn = async () => !!unpack(await kept() ?? '')
