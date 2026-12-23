/** Small local replacements for outside services, so a test never reaches the real ones. They live only while a persona works. */
import { execFileSync } from 'node:child_process'
import { createHash, createHmac, createPublicKey, createSign, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer as createHttp, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http'
import { createServer as createHttps } from 'node:https'
import { join } from 'node:path'
import { DATA_DIR } from '../config.ts'

export interface Listening { port: number; stop: () => void }
export const b64 = (v: string | Buffer | object) => Buffer.from(typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v)).toString('base64url')
export const body = async (req: IncomingMessage) => { const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer); return Buffer.concat(parts) }
export const json = (res: ServerResponse, status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }

export function certificate() {
  const dir = join(DATA_DIR, 'testbeds'), key = join(dir, 'localhost-key.pem'), cert = join(dir, 'localhost.pem')
  if (!existsSync(cert)) {
    mkdirSync(dir, { recursive: true })
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-days', '3650', '-keyout', key, '-out', cert], { stdio: 'ignore' })
  }
  return { key: readFileSync(key), cert: readFileSync(cert) }
}
export function listen(handler: (req: IncomingMessage, res: ServerResponse) => unknown, secure = false): Promise<Listening> {
  const run: RequestListener = (req, res) => { Promise.resolve(handler(req, res)).catch(e => { if (!res.headersSent) json(res, 500, { error: String(e?.message ?? e) }) }) }
  const server = secure ? createHttps(certificate(), run) : createHttp(run)
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve({ port: (server.address() as { port: number }).port, stop: () => { server.closeAllConnections(); server.close() } }))
  })
}

export const signHs256 = (claims: object, secret: string) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}` }

/** Stands in for Auth0: whoever presses "Log in" is signed in as this one person. */
export async function identityProvider(user: { sub: string; email: string; name: string }, appOrigin: () => string): Promise<Listening> {
  const { key, cert } = certificate(), codes = new Map<string, { nonce: string; client: string; challenge: string }>()
  const jwk = { ...createPublicKey(cert).export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' }
  const server = await listen(async (req, res) => {
    const url = new URL(req.url!, issuer)
    res.setHeader('access-control-allow-origin', appOrigin()); res.setHeader('access-control-allow-headers', '*'); res.setHeader('access-control-allow-credentials', 'true')
    if (req.method === 'OPTIONS') return void res.writeHead(204).end()
    if (url.pathname === '/.well-known/jwks.json') return json(res, 200, { keys: [jwk] })
    const to = url.searchParams.get(url.pathname === '/authorize' ? 'redirect_uri' : 'returnTo')
    if (url.pathname === '/authorize' || url.pathname === '/v2/logout') {
      if (!to || new URL(to).origin !== appOrigin()) return json(res, 400, { error: 'invalid redirect' })
      const back = new URL(to)
      if (url.pathname === '/authorize') {
        const code = randomUUID()
        codes.set(code, { nonce: url.searchParams.get('nonce') ?? '', client: url.searchParams.get('client_id') ?? '', challenge: url.searchParams.get('code_challenge') ?? '' })
        back.searchParams.set('code', code); back.searchParams.set('state', url.searchParams.get('state') ?? '')
      }
      return void res.writeHead(302, { location: back.href }).end()
    }
    if (url.pathname === '/oauth/token') {
      const raw = (await body(req)).toString(), form = raw.startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))
      const grant = codes.get(form.code); codes.delete(form.code)
      if (form.grant_type === 'authorization_code' && (!grant || createHash('sha256').update(String(form.code_verifier)).digest('base64url') !== grant.challenge)) return json(res, 400, { error: 'invalid_grant' })
      const now = Math.floor(Date.now() / 1000), head = `${b64({ alg: 'RS256', typ: 'JWT', kid: 'test' })}.${b64({ ...user, email_verified: true, updated_at: new Date().toISOString(), iss: issuer, aud: form.client_id, iat: now, exp: now + 86400, ...(grant ? { nonce: grant.nonce } : {}) })}`
      return json(res, 200, { access_token: randomUUID(), refresh_token: randomUUID(), id_token: `${head}.${createSign('RSA-SHA256').update(head).sign(key, 'base64url')}`, token_type: 'Bearer', expires_in: 86400, scope: 'openid profile email offline_access' })
    }
    return json(res, 404, { error: 'not found' })
  }, true)
  const issuer = `https://localhost:${server.port}/`
  return server
}

const LINES = ['That sounds like a good day. Tell me a little more about it, I want to hear the rest.', 'I spent the morning by the water and it cleared my head. What helps you switch off?', 'You make that sound easy. I would have given up halfway through.', 'Good question. I think I would pick the mountains, but only with decent coffee.', 'Ha, I was not expecting that. How did it end?', 'I like how you think about this. What made you change your mind?']
let turn = 0
/** The next line. They take turns because products reject a reply that repeats the last one. */
const line = () => LINES[turn++ % LINES.length]
/** The smallest value a JSON schema accepts, with readable text where a reply is expected. */
export function example(schema: any, root = schema, name = '', depth = 0): any {
  if (!schema || depth > 12) return null
  if (schema.$ref) return example(schema.$ref.replace(/^#\//, '').split('/').reduce((o: any, k: string) => o?.[k], root), root, name, depth + 1)
  if ('const' in schema) return schema.const
  if ('default' in schema && schema.default !== undefined) return schema.default
  if (schema.enum) return schema.enum[0]
  const any = schema.anyOf ?? schema.oneOf
  if (any) return any.some((s: any) => s.type === 'null') ? null : example(any[0], root, name, depth + 1)
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map((s: any) => example(s, root, name, depth + 1)))
  const type = Array.isArray(schema.type) ? (schema.type.includes('null') ? 'null' : schema.type[0]) : schema.type ?? (schema.properties ? 'object' : 'string')
  if (type === 'null') return null
  if (type === 'object') return Object.fromEntries(Object.entries(schema.properties ?? {}).filter(([k]) => !schema.required || schema.required.includes(k)).map(([k, v]) => [k, example(v, root, k, depth + 1)]))
  if (type === 'array') { const said = /repl|bubble|message|visible/i.test(name); return Array.from({ length: Math.max(schema.minItems ?? 0, said ? 1 : 0) }, () => example(schema.items, root, name, depth + 1)) }
  if (type === 'boolean') return false
  if (type === 'integer' || type === 'number') return schema.minimum ?? (schema.exclusiveMinimum !== undefined ? schema.exclusiveMinimum + 1 : 0)
  return line().slice(0, schema.maxLength ?? 400)
}
/** Answers like the OpenAI API, with one of a few friendly sentences. Costs nothing and sends nothing out. */
export async function languageModel(req: IncomingMessage, res: ServerResponse) {
  const q = JSON.parse((await body(req)).toString() || '{}'), usage = { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
  if (req.url!.includes('/embeddings')) {
    const n = q.dimensions ?? 1536, v = new Array(n).fill(1 / Math.sqrt(n)), list = Array.isArray(q.input) && typeof q.input[0] !== 'number' ? q.input : [q.input]
    return json(res, 200, { object: 'list', model: q.model, usage, data: list.map((_: unknown, index: number) => ({ object: 'embedding', index, embedding: q.encoding_format === 'base64' ? Buffer.from(new Float32Array(v).buffer).toString('base64') : v })) })
  }
  if (req.url!.includes('/moderations')) return json(res, 200, { id: 'test', model: 'test', results: (Array.isArray(q.input) ? q.input : [q.input]).map(() => ({ flagged: false, categories: { sexual: false, 'sexual/minors': false }, category_scores: {} })) })
  const format = q.response_format?.json_schema?.schema, tool = q.tools?.[0]?.function
  const content = format ? JSON.stringify(example(format)) : q.response_format?.type === 'json_object' ? '{}' : line()
  const message = tool && q.tool_choice && q.tool_choice !== 'auto' ? { role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_test', type: 'function', function: { name: tool.name, arguments: JSON.stringify(example(tool.parameters)) } }] } : { role: 'assistant', content }
  const common = { id: 'chatcmpl-test', created: Math.floor(Date.now() / 1000), model: q.model ?? 'test' }, finish_reason = 'tool_calls' in message ? 'tool_calls' : 'stop'
  if (!q.stream) return json(res, 200, { ...common, object: 'chat.completion', choices: [{ index: 0, message, finish_reason }], usage })
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = (choices: unknown[], extra = {}) => res.write(`data: ${JSON.stringify({ ...common, object: 'chat.completion.chunk', choices, ...extra })}\n\n`)
  send([{ index: 0, delta: message, finish_reason: null }]); send([{ index: 0, delta: {}, finish_reason }]); send([], { usage }); res.end('data: [DONE]\n\n')
}
