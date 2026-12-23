/**
 * Where the complaint job reads what real people wrote: public App Store reviews, Hacker News comments and public pages.
 * Everything it returns is also saved with an id, so the factory can check that a quote is really in it.
 * Names of reviewers are never read out or saved. Sites that refuse automated readers are left alone.
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { dirname } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

export interface Item { id: string; from: string; url: string; date: string; stars?: number; text: string }

const inside = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) inside.addSubnet(net, bits)
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inside.addSubnet(net, bits, 'ipv6')
export const isPublic = (ip: string) => { const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? ip; return !inside.check(v4, isIP(v4) === 6 ? 'ipv6' : 'ipv4') }

/** Reads a public address. A page may not send the factory to something on this computer or its network. */
async function get(address: string, hops = 0): Promise<{ url: string; type: string; body: string }> {
  const url = new URL(address)
  if (!/^https?:$/.test(url.protocol) || url.port || url.username) throw new Error('Only ordinary public web addresses can be read')
  const ips = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true })
  if (!ips.length || !ips.every(i => isPublic(i.address))) throw new Error('This address is not on the public web')
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'wurstcase/0.1', accept: 'text/html,application/json;q=0.9,*/*;q=0.5' } })
  const to = res.headers.get('location')
  if (res.status >= 300 && res.status < 400 && to) { if (hops > 4) throw new Error('Too many redirects'); return get(new URL(to, url).href, hops + 1) }
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new Error(`This site refuses automated readers (${res.status}). Leave it and use another source`)
  if (!res.ok) throw new Error(`The site answered ${res.status}`)
  return { url: url.href, type: res.headers.get('content-type') ?? '', body: (await res.text()).slice(0, 3_000_000) }
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export const toText = (html: string) => html.replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) || 32 : Number(e.slice(1)) || 32)) : ENTITY[e.toLowerCase()] ?? m)
  .replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

/** The feed gives one entry as an object and several as a list. */
export function reviewsOf(feed: any, app: string, country: string): Item[] {
  return [feed?.feed?.entry ?? []].flat().filter((e: any) => e['im:rating']).map((e: any) => ({
    id: `r${e.id.label}`, from: 'App Store review', url: `https://apps.apple.com/${country}/app/id${app}?see-all=reviews`,
    date: String(e.updated?.label ?? '').slice(0, 10), stars: Number(e['im:rating'].label), text: `${e.title?.label ?? ''}\n${e.content?.label ?? ''}`.trim(),
  }))
}

if (import.meta.main) {
  const file = process.env.FACTORY_ITEMS!
  mkdirSync(dirname(file), { recursive: true })
  const saved = new Set<string>(), names = new Map<string, string>()
  const save = (items: Item[]) => { for (const i of items) if (!saved.has(i.id)) { saved.add(i.id); appendFileSync(file, `${JSON.stringify(i)}\n`) } }
  const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })
  const safely = async (fn: () => Promise<string>) => { try { return text(await fn()) } catch (e) { return text(`That did not work: ${(e as Error).message}`) } }
  const show = (i: Item) => `[${i.id}] ${i.stars ? `${i.stars} of 5 stars, ` : ''}${i.date}\n${i.text.slice(0, 1500)}`
  const country = z.string().regex(/^[a-z]{2}$/).default('us')

  const server = new McpServer({ name: 'complaints', version: '1.0.0' })
  server.registerTool('find_apps', { description: 'Find apps in the App Store by name or category. Returns their ids.', inputSchema: { query: z.string(), country } }, ({ query, country }) => safely(async () => {
    const { results } = JSON.parse((await get(`https://itunes.apple.com/search?${new URLSearchParams({ term: query, entity: 'software', limit: '12', country })}`)).body)
    for (const r of results) names.set(String(r.trackId), r.trackName)
    return results.map((r: any) => `${r.trackId}  ${r.trackName} by ${r.sellerName}, ${r.userRatingCount ?? 0} ratings, average ${(r.averageUserRating ?? 0).toFixed(1)}`).join('\n') || 'No app matches'
  }))
  server.registerTool('reviews', { description: 'Read the newest App Store reviews of one app, critical ones by default. Each has an id in brackets, to cite with a quote. Go through several pages of 50 before you judge how common something is.', inputSchema: { app: z.string().regex(/^\d+$/), page: z.number().int().min(1).max(10).default(1), maxStars: z.number().int().min(1).max(5).default(3), sort: z.enum(['mostrecent', 'mosthelpful']).default('mostrecent'), country } }, ({ app, page, maxStars, sort, country }) => safely(async () => {
    // Apple's feed often answers with an empty list for an app that has reviews, so ask again before believing it.
    let all: Item[] = []
    for (let i = 0; i < 4 && !all.length; i++) {
      if (i) await new Promise(r => setTimeout(r, 1500 * i))
      all = reviewsOf(JSON.parse((await get(`https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${app}/sortby=${sort}/json`)).body), app, country)
    }
    if (!all.length) return `Apple returned no reviews for page ${page}. Its feed is unreliable, so this does not mean there are none. Try the other order, another page, or this one again later.`
    const items = all.filter(i => i.stars! <= maxStars).map(i => ({ ...i, from: `App Store review of ${names.get(app) ?? `app ${app}`}` }))
    save(items)
    return `${all.length} reviews on page ${page}, ${items.length} with ${maxStars} stars or fewer.\n\n${items.map(show).join('\n\n')}`
  }))
  server.registerTool('discussions', { description: 'Search comments on Hacker News. Good for professional and technical products.', inputSchema: { query: z.string() } }, ({ query }) => safely(async () => {
    const { hits } = JSON.parse((await get(`https://hn.algolia.com/api/v1/search?${new URLSearchParams({ query, tags: 'comment', hitsPerPage: '30' })}`)).body)
    const items: Item[] = hits.map((h: any) => ({ id: `h${h.objectID}`, from: 'Hacker News comment', url: `https://news.ycombinator.com/item?id=${h.objectID}`, date: String(h.created_at).slice(0, 10), text: toText(h.comment_text ?? '') }))
    save(items)
    return items.map(show).join('\n\n') || 'Nothing found'
  }))
  server.registerTool('read_page', { description: 'Read a public web page as plain text, such as a forum thread found with web search. Some sites refuse automated readers; leave those.', inputSchema: { url: z.string(), part: z.number().int().min(1).default(1) } }, ({ url, part }) => safely(async () => {
    const got = await get(url), body = /html/.test(got.type) ? toText(got.body) : got.body, size = 12_000, parts = Math.max(1, Math.ceil(body.length / size))
    const item = { id: `p${Buffer.from(got.url).toString('base64url').slice(-14)}`, from: new URL(got.url).hostname.replace(/^www\./, ''), url: got.url, date: '', text: body }
    save([item])
    return `[${item.id}] ${got.url}, part ${part} of ${parts}\n\n${body.slice((part - 1) * size, part * size)}`
  }))
  process.stdin.on('close', () => process.exit(0))
  await server.connect(new StdioServerTransport())
}
