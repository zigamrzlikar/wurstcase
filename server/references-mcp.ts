/**
 * Lets a design review look at real screens, as a small MCP server on stdio.
 * Only Mobbin's public pages, which allow assistants, and sites the founder named. Dribbble and X answer automated visitors with a check
 * or a refusal, so those two are only read through web search.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { chromium } from 'playwright-core'
import { z } from 'zod'
import { chromiumPath } from './chromium.ts'

const shots = process.env.FACTORY_SHOTS!, MAX = Number(process.env.FACTORY_LOOKS) || 14
/** The first is where a bare path leads. */
const sites = (process.env.FACTORY_SITES || 'https://mobbin.com').split(' ').map(s => new URL(s)), HOSTS = sites.map(s => s.hostname.replace(/^www\./, ''))
const allowed = (host: string) => HOSTS.some(h => host === h || host === `www.${h}`)
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ executablePath: chromiumPath(), timeout: 20_000 })
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, userAgent: 'Mozilla/5.0 (compatible; Wurstcase/0.1; opened for one person by their coding agent)' })
await context.route('**/*', r => {
  const q = r.request(), main = q.isNavigationRequest() && !q.frame().parentFrame()
  return (main && !allowed(new URL(q.url()).hostname)) || !['GET', 'HEAD', 'OPTIONS'].includes(q.method()) ? r.abort('blockedbyclient') : r.continue()
})
const page = await context.newPage()
page.setDefaultTimeout(8000)
let taken = 0

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })
async function show() {
  if (taken >= MAX) return text('You have seen enough pictures. Finish with what you have.')
  await page.waitForTimeout(1500)
  const name = `ref-${++taken}.jpg`, buf = await page.screenshot({ path: join(shots, name), type: 'jpeg', quality: 70, scale: 'css' })
  const links = (await page.$$eval('a[href^="/"]', as => [...new Set(as.map(a => a.getAttribute('href')!))])).filter(l => new URL(page.url()).hostname !== 'mobbin.com' || l.startsWith('/explore')).slice(0, 40)
  return { content: [{ type: 'image' as const, data: buf.toString('base64'), mimeType: 'image/jpeg' }, { type: 'text' as const, text: `Saved as ${name}. ${page.url()}\n${await page.title()}\nOther pages: ${links.join(' ')}` }] }
}
const attempt = async (fn: () => Promise<unknown>) => { try { await fn(); return await show() } catch (e) { return text(`That did not work: ${(e as Error).message.split('\n')[0]}`) } }

const server = new McpServer({ name: 'references', version: '1.0.0' })
server.registerTool('open', { description: `Open a public page and see it as a picture. Only these sites: ${HOSTS.join(', ')}. ${HOSTS.includes('mobbin.com') ? 'On Mobbin, for example https://mobbin.com/explore/web/screens/dashboard or https://mobbin.com/explore/mobile/screens/onboarding.' : ''}`, inputSchema: { path: z.string() } }, ({ path }) => attempt(async () => {
  const url = new URL(path, page.url().startsWith('http') ? page.url() : sites[0])
  if (url.protocol !== 'https:' || !allowed(url.hostname)) throw new Error(`Only ${HOSTS.join(', ')} can be opened here`)
  const r = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  if (!r || r.status() !== 200) throw new Error(`${url.hostname} answered ${r?.status() ?? 'nothing'}`)
}))
server.registerTool('scroll', { description: 'Scroll down one screen and see it.' }, () => attempt(() => page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.85))))

const quit = async () => { await browser.close().catch(() => {}); process.exit(0) }
process.stdin.on('close', quit); process.on('SIGTERM', quit); process.on('SIGINT', quit)
await server.connect(new StdioServerTransport())
