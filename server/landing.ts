/** Opens the page a link leads to, the way somebody who clicks on it does. It looks at the page and runs nothing on it. */
import { lookup } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { address } from './marketing-rules.ts'

export interface Landed { status: number; at: string; html: string; ms: number }
const MOST = 2_000_000, WAIT = 20_000
/** Addresses inside a network, or for special use. A public link has no business there. */
// Two lists: one list would also hold an IPv4 address against the ranges of IPv6.
const four = new BlockList(), six = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) four.addSubnet(net, bits, 'ipv4')
// Only 2000::/3 is public. In there, 2002::/16 and 2001::/32 carry an IPv4 address of anybody's choice.
for (const [net, bits] of [['::', 3], ['4000::', 2], ['8000::', 1], ['2001::', 32], ['2002::', 16]] as const) six.addSubnet(net, bits, 'ipv6')
export const isInside = (ip: string) => { const v = isIP(ip); return !v || (v === 6 ? six.check(ip, 'ipv6') : four.check(ip, 'ipv4')) }
/** Looks a name up once and refuses before anything connects, so the address that was checked is the one that is used. */
const guarded: LookupFunction = (name, o, done) => lookup(name, { ...o, all: true }, (e, all) => {
  const list = all as unknown as { address: string; family: number }[]
  if (e) return done(e, '', 0)
  if (!list.length || list.some(a => isInside(a.address))) return done(new Error('It leads into a private network'), '', 0)
  if (o.all) (done as any)(null, list); else done(null, list[0].address, list[0].family)
})
const once = (url: string, signal: AbortSignal) => new Promise<{ status: number; to?: string; html: string }>((ok, no) => {
  const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '')
  // A bare address is never looked up, so it is checked here.
  if (isIP(host) && isInside(host)) return no(new Error('It leads into a private network'))
  const r = (u.protocol === 'https:' ? https : http).get(u, { lookup: guarded, signal, agent: false, headers: { 'user-agent': 'wurstcase/0.1', accept: 'text/html,*/*;q=0.5', 'accept-encoding': 'gzip, deflate, br' } }, res => {
    const status = res.statusCode ?? 0, to = res.headers.location
    if (status >= 300 && status < 400 && to) { res.destroy(); return ok({ status, to, html: '' }) }
    const zip = { gzip: createGunzip, deflate: createInflate, br: createBrotliDecompress }[String(res.headers['content-encoding'] ?? '').toLowerCase()], body = zip ? res.pipe(zip()) : res, parts: Buffer[] = []; let size = 0
    const end = () => { ok({ status, html: Buffer.concat(parts).subarray(0, MOST).toString('utf8') }); r.destroy() }
    res.on('error', no); body.on('error', no); body.on('end', end); body.on('data', (b: Buffer) => { parts.push(b); size += b.length; if (size >= MOST) { body.pause(); end() } })
  })
  r.on('error', no)
})
export async function visit(link: string): Promise<Landed> {
  const start = Date.now(), signal = AbortSignal.timeout(WAIT); let at = link
  for (let hop = 0; hop < 6; hop++) {
    const url = address(at); if (!url) throw new Error('It leads to an address that is not public')
    const r = await once(url, signal).catch(e => { throw signal.aborted ? new Error('It did not answer in 20 seconds') : e })
    if (r.to) { at = new URL(r.to, url).href; continue }
    return { status: r.status, at: url, html: r.html, ms: Date.now() - start }
  }
  throw new Error('It is sent on more than five times')
}
let opener = visit
/** Tests bring their own web. */
export const useOpener = (fn: typeof visit) => { opener = fn }
export const land = (link: string) => opener(link)
