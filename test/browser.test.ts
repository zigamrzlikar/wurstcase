import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

test('the persona browser reads and clicks, but cannot change data or leave the product', { timeout: 45_000 }, async t => {
  const posts: string[] = []
  const site = createServer((req, res) => {
    if (req.method === 'POST') posts.push(req.url!)
    res.setHeader('content-type', 'text/html')
    if (req.url === '/export') return res.end(`<button onclick="const a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob(['x']));a.download='chat.csv';a.click()">Export</button><button onclick="alert('Saved for you')">Save</button>`)
    if (req.url === '/long') return res.end(`${'<p>A long list item that fills the page</p>'.repeat(900)}<div role="dialog" aria-label="Setup"><select aria-label="Country"><option>Slovenia</option><option>India</option></select></div>`)
    if (req.url === '/invite') return res.end('<input aria-label="Email of your friend">')
    res.end(`<h1>Shop</h1><button onclick="document.querySelector('h1').textContent='Clicked'">Go</button><form method="post" action="/buy"><button>Buy</button></form><a href="https://example.com/">Away</a>`)
  }).listen(0, '127.0.0.1')
  await new Promise(r => site.once('listening', r))
  const shots = mkdtempSync(join(tmpdir(), 'shots-'))
  const client = new Client({ name: 't', version: '1' })
  t.after(async () => { await client.close(); site.close(); site.closeAllConnections() })
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '../server/browser-mcp.ts')], env: { ...process.env as Record<string, string>, FACTORY_URL: `http://127.0.0.1:${(site.address() as any).port}`, FACTORY_SHOTS: shots, FACTORY_ALLOW_WRITES: '0' } }))
  const call = async (name: string, args: object = {}) => ((await client.callTool({ name, arguments: args as any })).content as any[]).map(c => c.text ?? c.type).join('\n')
  const ref = (page: string, label: string) => new RegExp(`"${label}".*?\\[ref=(\\w+)\\]`).exec(page)![1]

  let page = await call('open', { path: '/' })
  assert.match(page, /Shop/)
  page = await call('click', { ref: ref(page, 'Go'), element: 'Go' })
  assert.match(page, /Clicked/)
  page = await call('click', { ref: ref(page, 'Buy'), element: 'Buy' })
  assert.match(page, /Blocked by the test setup.*POST/)
  assert.deepEqual(posts, [])
  await call('open', { path: '/' }); page = await call('look')
  assert.match(await call('click', { ref: ref(page, 'Away'), element: 'Away' }), /leaves the product/)
  assert.match(await call('open', { path: 'https://example.com' }), /did not work/)
  page = await call('open', { path: '/long' })
  assert.match(page, /part 1 of/)
  assert.match(await call('choose', { ref: ref(page, 'Country'), option: 'India' }), /India" \[selected\]/)
  assert.match(await call('look', { part: 2 }), /part 2 of/)
  page = await call('open', { path: '/invite' })
  assert.match(await call('type', { ref: ref(page, 'Email of your friend'), text: 'ana@gmail.com' }), /example\.com/)
  page = await call('look')
  assert.doesNotMatch(page, /ana@gmail/)
  assert.match(await call('type', { ref: ref(page, 'Email of your friend'), text: 'ana@example.com' }), /ana@example\.com/)
  page = await call('open', { path: '/export' })
  assert.match(await call('click', { ref: ref(page, 'Export'), element: 'Export' }), /A file was downloaded: chat\.csv/)
  page = await call('look')
  assert.doesNotMatch(page, /downloaded/)
  assert.match(await call('click', { ref: ref(page, 'Save'), element: 'Save' }), /alert box saying "Saved for you"/)
  await call('open', { path: '/' })
  assert.match(await call('screenshot'), /1\.jpg/)
  assert.deepEqual(readdirSync(shots), ['1.jpg'])
})
