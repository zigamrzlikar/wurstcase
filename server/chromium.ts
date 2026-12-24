import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { HOME } from './config.ts'

function cache() {
  const override = process.env.PLAYWRIGHT_BROWSERS_PATH
  if (override === '0') return resolve(createRequire(import.meta.url).resolve('playwright-core/package.json'), '../.local-browsers')
  if (override) return resolve(process.env.INIT_CWD || process.cwd(), override)
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA || join(HOME, 'AppData/Local'), 'ms-playwright')
  if (process.platform === 'darwin') return join(HOME, 'Library/Caches/ms-playwright')
  return join(process.env.XDG_CACHE_HOME || join(HOME, '.cache'), 'ms-playwright')
}

/** Uses the newest Playwright browser already on this computer. */
export function findChromium(): string | null {
  const dir = cache(), builds = existsSync(dir) ? readdirSync(dir).filter(d => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : []
  for (const b of builds) for (const sub of readdirSync(join(dir, b))) for (const bin of ['headless_shell', 'chrome-headless-shell']) {
    const p = join(dir, b, sub, process.platform === 'win32' ? bin + '.exe' : bin)
    if (existsSync(p)) return p
  }
  return null
}
export function chromiumPath(): string {
  const p = findChromium()
  if (!p) throw new Error('The browser for personas is not installed. Get it in Settings.')
  return p
}
let getting: Promise<void> | null = null
/** Downloads it with Playwright's own installer. Only ever started by you. */
export const getChromium = () => getting ??= new Promise<void>((done, fail) => {
  const cli = resolve(createRequire(import.meta.url).resolve('playwright-core/package.json'), '../cli.js')
  execFile(process.execPath, [cli, 'install', 'chromium-headless-shell'], { timeout: 600_000 }, (e, out, err) => { getting = null; e ? fail(new Error(`The browser could not be downloaded: ${`${out}\n${err}`.trim().split('\n').at(-1)}`)) : done() })
})
