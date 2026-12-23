/** Makes the pictures of the README from the demo factory, in light and dark: `npm run pictures`. Everything on them is made up. */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright-core'
import { findChromium } from '../server/chromium.ts'

const ROOT = join(import.meta.dirname, '..'), OUT = join(ROOT, 'assets/readme'), DEMO = 4461, FRESH = 4462, only = process.argv.slice(2)
const wanted = (name: string) => !only.length || only.includes(name)
mkdirSync(OUT, { recursive: true })
const data = (file: string, type: string) => `data:${type};base64,${readFileSync(resolve(ROOT, file)).toString('base64')}`
const fresh = mkdtempSync(join(tmpdir(), 'wurstcase-pictures-'))
const start = (file: string, env: object) => spawn(process.execPath, [join(ROOT, file)], { env: { ...process.env, FACTORY_QUIET: '1', FACTORY_DEMO: '1', ...env }, stdio: 'ignore' })
/** What the first page would find on a computer with both agents. */
const SETUP = {
  ready: false, agent: 'claude', apiBilling: false, broken: [], folders: [{ path: '/home/you/projects', chosen: true, repos: 3 }], tools: { git: true, browser: true, github: 'ready' },
  agents: [['claude', 'Claude Code', 'max'], ['codex', 'Codex', 'plus']].map(([id, label, plan]) => ({ id, label, install: '', signIn: '', state: 'ready', billing: 'subscription', plan })),
}
const FOUND = [['Crumbline', 2], ['Loopstitch', 4], ['Mossbook', 0]].map(([name, days]) => ({ name, bundle: null, repos: [{ name: String(name).toLowerCase(), path: `/home/you/projects/${String(name).toLowerCase()}` }], lastCommit: days ? `${days} days ago` : '3 hours ago', hasUi: true, keptOut: false }))

const strip = async (p: Page, name: string) => { await p.getByRole('button', { name: new RegExp(`^${name}`) }).or(p.getByRole('link', { name: new RegExp(`^${name}`) })).last().click(); await p.waitForTimeout(900) }
const SCREENS: [name: string, at: string, height: number, then?: (p: Page) => Promise<unknown>][] = [
  ['projects', '#/', 480], ['persona', '#/p/crumbline/persona-nina', 860], ['discover', '#/p/crumbline', 860], ['building', '#/p/crumbline', 640, p => strip(p, 'Build')],
  ['backlog', '#/backlog', 720], ['build', '#/build', 720], ['rivals', '#/p/crumbline/competitors', 860], ['core', '#/p/loopstitch/core', 860],
]

const font = `@font-face{font-family:Sans;src:url(${data(fileURLToPath(import.meta.resolve('@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2')), 'font/woff2')});font-weight:400 700}`
const base = `${font}*{box-sizing:border-box;margin:0}:root{--ink:light-dark(#16181b,#f3f1ee);--muted:light-dark(#646a71,#a5a19b);--card:light-dark(#fff,#1d1e21);--line:light-dark(#e4dfd8,#34332f);--paper:light-dark(#fbf6f0,#141416);--wurst:light-dark(#cf4419,#f0713f);--soft:light-dark(#fbe3d7,#3d2118);--you:light-dark(#16181b,#f3f1ee);--on:light-dark(#fff,#16181b)}body{font:400 21px/1.4 Sans;color:var(--ink);width:1600px;background:transparent}h2{font-weight:650;letter-spacing:-.025em}.paper{background:var(--paper);border:1px solid var(--line);border-radius:28px;position:relative;overflow:hidden}`
/** A sausage, lying down. */
const wurst = (w: number, h = 34, id = 'w') => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;flex:none"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f58a5c"/><stop offset=".35" stop-color="#e2562a"/><stop offset="1" stop-color="#a93410"/></linearGradient></defs><path d="M0 ${h * .36}l7 ${h * .1}v${h * .08}l-7 ${h * .1}ZM${w} ${h * .36}l-7 ${h * .1}v${h * .08}l7 ${h * .1}Z" fill="#a93410"/><rect x="5" y="2" width="${w - 10}" height="${h - 4}" rx="${(h - 4) / 2}" fill="url(#${id})"/><rect x="${h * .6}" y="${h * .2}" width="${Math.max(0, w - h * 1.6)}" height="${h * .12}" rx="${h * .06}" fill="#fff" opacity=".38"/></svg>`
const icon = (d: string) => `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
const I = {
  code: icon('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16"/>'), person: icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'), rivals: icon('<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>'), look: icon('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
  plan: icon('<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>'), build: icon('<path d="M4 6l6 6-6 6M12 18h8"/>'), check: icon('<path d="M4 12l5 6L20 6"/>'), merge: icon('<circle cx="6" cy="5" r="2.4"/><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="12" r="2.4"/><path d="M6 7.4v9.2M6 8c1 3 5 4 9.6 4"/>'), inbox: icon('<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l2 3h4l2-3h5"/>'), folder: icon('<path d="M3 6h7l2 3h9v10H3z"/>'),
}
const tile = (i: string, title: string, says: string, you = false) => `<div class="tile ${you ? 'you' : ''}"><i>${i}</i><b>${title}</b><span>${says}</span></div>`
const tiles = `.tile{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px 20px;display:grid;grid-template-columns:auto 1fr;gap:2px 14px;align-items:center}.tile i{grid-row:span 2;width:52px;height:52px;border-radius:14px;background:var(--soft);color:var(--wurst);display:grid;place-items:center}.tile b{font-weight:650;font-size:22px;letter-spacing:-.01em}.tile span{color:var(--muted);font-size:18px;line-height:1.3}.tile.you{background:var(--you);color:var(--on);border-color:var(--you)}.tile.you i{background:var(--wurst);color:#fff}.tile.you span{color:inherit;opacity:.72}`

const GRAPHICS: Record<string, (dark: boolean) => string> = {
  banner: dark => `<style>.b{height:600px;padding:0 0 0 76px;display:flex;align-items:center}.b .t{width:600px}.b img.m{width:470px;display:block;margin-bottom:38px}h2{font-size:52px;line-height:1.06}.b p{color:var(--muted);font-size:25px;margin-top:20px}.shot{position:absolute;left:740px;top:70px;width:900px;height:600px;overflow:hidden;border-radius:16px;border:1px solid var(--line);box-shadow:0 40px 90px #0004}.shot img{width:1260px;margin-left:-215px;display:block}</style><div class="paper b"><div class="t"><img class="m" src="${data(`assets/brand/wordmark-${dark ? 'dark' : 'light'}.png`, 'image/png')}"><h2>Finds the worst case before your users do.</h2><p>A factory for your software projects. It runs on your computer, with the coding agent you already pay for.</p></div><div class="shot"><img src="${data(`assets/readme/persona-${dark ? 'dark' : 'light'}.webp`, 'image/webp')}"></div></div>`,
  flow: () => `<style>${tiles}.f{padding:44px;display:grid;grid-template-columns:270px 70px 400px 70px 1fr;align-items:center}h2{font-size:27px;margin-bottom:16px}h2 small{display:block;font-size:18px;font-weight:400;letter-spacing:0;color:var(--muted)}.s{display:grid;gap:12px}.side .tile{grid-template-columns:1fr;justify-items:start;gap:8px}.side .tile i{grid-row:auto}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.link{margin:0 -4px}</style><div class="paper f">
    <div class="side s">${tile(I.folder, 'Your projects', 'Git repositories on your computer')}${tile(I.inbox, 'Requests', 'GitHub issues, Linear, Jira')}</div><div class="link">${wurst(78, 30, 'a')}</div>
    <div><h2>Discover <small>What is worth building?</small></h2><div class="s">${tile(I.code, 'Read the code', 'What works, what is missing')}${tile(I.person, 'Send personas', 'They use it in a real browser')}${tile(I.rivals, 'Study rivals', 'With a source for every claim')}${tile(I.look, 'Judge the design', 'On desktop and phone')}</div></div><div class="link">${wurst(78, 30, 'b')}</div>
    <div><h2>Build <small>One ranked backlog, and nothing is merged for you</small></h2><div class="two">${tile(I.check, '1. You choose', 'Keep it or dismiss it', true)}${tile(I.plan, '2. Agent plans', 'Steps, files and size')}${tile(I.check, '3. You approve', 'Medium and large plans', true)}${tile(I.build, '4. Agent builds', 'In its own clone')}${tile(I.person, '5. Persona retries', 'Is it really fixed?')}${tile(I.merge, '6. You merge', 'It is a draft until then', true)}</div></div></div>`,
  finding: () => { const s: [string, string, string, boolean][] = [[I.person, 'Nina', 'loses the basket at the checkout', false], [I.look, 'Proof', 'repeats the steps: it is true', false], [I.check, 'You', 'keep the finding', true], [I.build, 'Agent', 'fixes it, and the tests run', false], [I.merge, 'Draft', 'pull request on GitHub', false], [I.person, 'Nina', 'tries again and can pay', false], [I.check, 'You', 'merge it', true]]
    return `<style>.j{padding:46px 40px 42px;display:flex;justify-content:space-between;align-items:start}.j>div{width:186px;text-align:center}.j i{width:78px;height:78px;border-radius:50%;margin:0 auto 18px;display:grid;place-items:center;background:var(--soft);color:var(--wurst)}.j .you i{background:var(--you);color:var(--on)}.j b{display:block;font-size:24px;font-weight:650}.j span{color:var(--muted);font-size:19px;line-height:1.3;display:block}.j svg.x{margin:24px -34px 0}.j>svg{margin:26px -40px 0}</style><div class="paper j">${s.map(([i, b, t, you], n) => `${n ? wurst(56, 24, `j${n}`) : ''}<div class="${you ? 'you' : ''}"><i>${i}</i><b>${b}</b><span>${t}</span></div>`).join('')}</div>` },
  privacy: () => `<style>${tiles}.p{padding:44px;display:grid;grid-template-columns:900px 1fr;gap:56px;align-items:stretch}h2{font-size:27px;margin-bottom:18px}.home{border:2px dashed var(--wurst);border-radius:24px;padding:28px}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.out{padding:14px 0;display:grid;gap:12px;align-content:start}</style><div class="paper p"><div class="home"><h2>Stays on your computer</h2><div class="two">${tile(I.folder, 'Your code', 'The folders are never written to')}${tile(I.inbox, 'Findings and plans', 'In one database file')}${tile(I.person, 'Persona visits', 'In a browser of their own')}${tile(I.check, 'Your sign-ins', 'With the agent, not the factory')}${tile(I.build, 'Fixes', 'In a clone of their own')}${tile(I.look, 'The page', 'Opens only on this computer')}</div></div><div class="out"><h2>Leaves it</h2>${tile(I.code, 'What the agent reads', 'To its provider, as always')}${tile(I.rivals, 'Research', 'Searches about rivals and reviews')}${tile(I.merge, 'What you send', 'Draft pull requests and issues')}</div></div>`,
  links: () => `<div style="display:flex;justify-content:center;padding:6px 0">${[0, 1, 2, 3, 4].map(n => `<div style="margin:0 -2px">${wurst(92, 28, `l${n}`)}</div>`).join('')}</div>`,
}

const servers = [start('scripts/demo.ts', { FACTORY_PORT: String(DEMO) }), start('server/index.ts', { FACTORY_PORT: String(FRESH), FACTORY_DATA: fresh })]
for (const port of [DEMO, FRESH]) for (let i = 0; i < 60; i++) { if (await fetch(`http://localhost:${port}/api/state`).then(r => r.ok, () => false)) break; await new Promise(r => setTimeout(r, 250)) }
const browser = await chromium.launch({ executablePath: findChromium()! })


/** A smaller file than PNG, and GitHub shows it. */
async function save(p: Page, name: string, png: Buffer) {
  const url = await p.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d')!.drawImage(i, 0, 0); return c.toDataURL('image/webp', .88) }, `data:image/png;base64,${png.toString('base64')}`)
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(url.split(',')[1], 'base64'))
}
try {
  await Promise.all((['light', 'dark'] as const).map(async colorScheme => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1.5, colorScheme, reducedMotion: 'reduce' }), blank = await c.newPage()
    for (const [name, at, height, then] of SCREENS) if (wanted(name)) {
      const p = await c.newPage(); await p.setViewportSize({ width: 1440, height }); await p.goto(`http://localhost:${DEMO}/${at}`); await p.waitForTimeout(1500); await then?.(p)
      await save(blank, `${name}-${colorScheme}`, await p.screenshot()); await p.close()
    }
    if (wanted('setup')) {
      const p = await c.newPage(); await p.setViewportSize({ width: 1440, height: 640 }); await p.route('**/api/setup', r => r.fulfill({ json: SETUP })); await p.route('**/api/discover', r => r.fulfill({ json: FOUND }))
      await p.goto(`http://localhost:${FRESH}/`); await p.waitForTimeout(1500); await save(blank, `setup-${colorScheme}`, await p.screenshot()); await p.close()
    }
    for (const [name, draw] of Object.entries(GRAPHICS)) if (wanted(name)) {
      const p = await c.newPage(); await p.setViewportSize({ width: 1600, height: 900 })
      await p.setContent(`<html style="color-scheme:${colorScheme}"><style>${base}</style><body>${draw(colorScheme === 'dark')}</body></html>`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200)
      await save(blank, `${name}-${colorScheme}`, await p.locator('body > :last-child').screenshot({ omitBackground: true })); await p.close()
    }
    await c.close()
  }))
} finally { await browser.close(); for (const s of servers) s.kill(); rmSync(fresh, { recursive: true, force: true }) }
