/**
 * The browser a persona uses, as a small MCP server on stdio.
 * It stays on the product's own site, and unless FACTORY_ALLOW_WRITES=1 it blocks every request that could change data.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { chromium, devices, type Page } from 'playwright-core'
import { z } from 'zod'
import { chromiumPath } from './chromium.ts'
import { realAddresses } from './guests.ts'

const start = new URL(process.env.FACTORY_URL!)
const allowWrites = process.env.FACTORY_ALLOW_WRITES === '1'
/** Local addresses the product itself uses, such as its API. Never anything outside this computer. */
const own = new Set([start.origin, ...(process.env.FACTORY_ORIGINS ?? '').split(',').filter(o => /^https?:\/\/localhost:\d+$/.test(o))])
const shots = process.env.FACTORY_SHOTS!
mkdirSync(shots, { recursive: true })

const browser = await chromium.launch({ executablePath: chromiumPath(), timeout: 20_000 })
const context = await browser.newContext({
  ...(process.env.FACTORY_DEVICE === 'mobile' ? devices['iPhone 15'] : { viewport: { width: 1360, height: 860 } }),
  ignoreHTTPSErrors: ['localhost', '127.0.0.1', '[::1]'].includes(start.hostname), // a dev server's own certificate
})
let blocked: string[] = [], problems: string[] = [], happened: string[] = [], shot = 0

await context.route('**/*', route => {
  const req = route.request(), url = new URL(req.url())
  const leaving = req.isNavigationRequest() && req.frame() === req.frame().page().mainFrame() && !own.has(url.origin)
  const writing = !['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && (!allowWrites || !own.has(url.origin))
  if (leaving || writing) { blocked.push(`${req.method()} ${url.origin}${url.pathname}${leaving ? ' (leaves the product)' : ''}`); return route.abort('blockedbyclient') }
  return route.continue()
})

// What a returning visitor's browser would already hold, such as the plan of a product that keeps it there.
const storage = process.env.FACTORY_STORAGE
if (storage) await context.addInitScript(({ origin, items }) => {
  if (location.origin === origin) for (const [k, v] of Object.entries(items)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v)
}, { origin: start.origin, items: JSON.parse(storage) as Record<string, string> })

const page: Page = await context.newPage()
context.on('page', p => { if (p !== page) { happened.push('A new tab opened, and was closed because this browser has only one'); void p.close() } })
// Things a person would notice but the page itself does not show.
page.on('download', d => { happened.push(`A file was downloaded: ${d.suggestedFilename()}`); void d.delete().catch(() => {}) })
page.on('dialog', d => { happened.push(`The browser showed a ${d.type()} box saying "${d.message().slice(0, 200)}", and it was closed`); void d.dismiss() })
page.on('pageerror', e => problems.push(`Page error: ${e.message.slice(0, 200)}`))
page.on('response', r => { if (r.status() >= 400 && own.has(new URL(r.url()).origin)) problems.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`) })
page.setDefaultTimeout(8000)

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] })
const PART = 14_000
/** An open dialog is often last in the page, so it goes first; the rest of a long page is read in parts. */
function arrange(tree: string) {
  const lines = tree.split('\n'), at = lines.findIndex(l => /^\s*- (alert)?dialog\b/.test(l))
  if (at < 0) return tree
  const depth = lines[at].search(/\S/)
  let end = at + 1
  while (end < lines.length && lines[end].search(/\S/) > depth) end++
  return ['OPEN DIALOG:', ...lines.splice(at, end - at), 'PAGE BEHIND IT:', ...lines].join('\n')
}
async function look(part = 1) {
  await page.waitForLoadState('domcontentloaded').catch(() => {})
  await page.waitForTimeout(500)
  const tree = arrange(await page.locator('body').ariaSnapshot({ mode: 'ai' })), parts = Math.max(1, Math.ceil(tree.length / PART))
  const notes = [
    happened.length && happened.join('; '),
    blocked.length && `Blocked by the test setup, NOT a product fault: ${[...new Set(blocked)].slice(0, 6).join('; ')}`,
    problems.length && `Problems the page reported: ${[...new Set(problems)].slice(0, 6).join('; ')}`,
  ].filter(Boolean).join('\n')
  blocked = []; problems = []; happened = []
  return text(`Page: ${await page.title()}\nAddress: ${page.url()}\n${notes}\n\n${tree.slice((part - 1) * PART, part * PART)}${parts > 1 ? `\n(part ${part} of ${parts}; use look with a part number to read the others)` : ''}`)
}
const act = (fn: () => Promise<unknown>) => async () => { try { await fn(); return await look() } catch (e) { return text(`That did not work: ${(e as Error).message.split('\n')[0]}`) } }
const target = (ref: string) => page.locator(`aria-ref=${ref}`)

const server = new McpServer({ name: 'browser', version: '1.0.0' })
server.registerTool('open', { description: 'Open a path of the product, such as / or /pricing. Returns the page as a tree with refs.', inputSchema: { path: z.string() } }, ({ path }) => act(() => {
  const url = new URL(path, start)
  if (url.origin !== start.origin) throw new Error('Only pages of this product can be opened')
  return page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60_000 })
})())
server.registerTool('look', { description: 'Read the current page again. Long pages come in parts.', inputSchema: { part: z.number().int().min(1).optional() } }, async ({ part }) => { try { return await look(part) } catch (e) { return text(`That did not work: ${(e as Error).message.split('\n')[0]}`) } })
server.registerTool('click', { description: 'Click an element by its ref from the tree, such as e12.', inputSchema: { ref: z.string(), element: z.string().describe('What you are clicking, in words') } }, ({ ref }) => act(() => target(ref).click())())
server.registerTool('type', { description: 'Fill a field by its ref. Use made-up test data only.', inputSchema: { ref: z.string(), text: z.string(), submit: z.boolean().optional() } }, ({ ref, text: value, submit }) => act(async () => { const real = realAddresses(value); if (real.length) throw new Error(`${real[0]} could belong to a real person. Use a made-up address that ends in @example.com`); await target(ref).fill(value); if (submit) await target(ref).press('Enter') })())
server.registerTool('choose', { description: 'Pick an option of a select field by its label.', inputSchema: { ref: z.string(), option: z.string() } }, ({ ref, option }) => act(() => target(ref).selectOption({ label: option }))())
server.registerTool('press', { description: 'Press a key, such as Escape or Tab.', inputSchema: { key: z.string() } }, ({ key }) => act(() => page.keyboard.press(key))())
server.registerTool('scroll', { description: 'Scroll by one screen.', inputSchema: { direction: z.enum(['down', 'up']) } }, ({ direction }) => act(() => page.evaluate(d => window.scrollBy(0, d * window.innerHeight * 0.85), direction === 'down' ? 1 : -1))())
server.registerTool('wait', { description: 'Wait up to 30 seconds for something slow, such as a reply, then read the page.', inputSchema: { seconds: z.number().min(1).max(30) } }, ({ seconds }) => act(() => page.waitForTimeout(seconds * 1000))())
server.registerTool('back', { description: 'Go back one page.' }, () => act(() => page.goBack())())
if (process.env.FACTORY_RESIZE === '1') server.registerTool('size', { description: 'Switch between desktop and phone size, then read the page.', inputSchema: { device: z.enum(['desktop', 'phone']) } }, ({ device }) => act(() => page.setViewportSize(device === 'phone' ? { width: 390, height: 844 } : { width: 1360, height: 860 }))())
server.registerTool('screenshot', { description: 'See the current screen as a picture. Returns its file name, to cite as evidence.' }, async () => {
  const name = `${++shot}.jpg`
  const buf = await page.screenshot({ path: join(shots, name), type: 'jpeg', quality: 70, scale: 'css' })
  return { content: [{ type: 'image' as const, data: buf.toString('base64'), mimeType: 'image/jpeg' }, { type: 'text' as const, text: `Saved as ${name}` }] }
})

const quit = async () => { await browser.close().catch(() => {}); process.exit(0) }
process.stdin.on('close', quit); process.on('SIGTERM', quit); process.on('SIGINT', quit)
await server.connect(new StdioServerTransport())
