import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { chromiumPath } from '../server/chromium.ts'
import { freePort } from '../server/devserver.ts'

test('enrol a repo from its parent folder and score a feature without an agent', { timeout: 60_000 }, async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'wurstcase-onboarding-'))
  const parent = join(tmp, 'My Projects'), repo = join(parent, 'loopstitch')
  execFileSync('git', ['init', '-q', repo])
  const port = await freePort(), url = `http://127.0.0.1:${port}`
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: tmp, USERPROFILE: tmp, FACTORY_DATA: join(tmp, 'data'), FACTORY_PORT: String(port),
    FACTORY_QUIET: '1', FACTORY_CLAUDE: '', FACTORY_CODEX: '', FACTORY_GH: '', FACTORY_KNOWLEDGE: '' }
  delete env.FACTORY_PROJECTS
  const app = spawn(process.execPath, [join(import.meta.dirname, '../server/index.ts')], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(async () => {
    if (app.exitCode === null && app.signalCode === null) { app.kill(); await once(app, 'exit') }
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
  })
  await once(app.stdout, 'data', { signal: AbortSignal.timeout(15_000) })

  const browser = await chromium.launch({ executablePath: chromiumPath() })
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(10_000)
  await page.route('**/*', route => route.request().url().startsWith(url + '/') ? route.continue() : route.abort())
  await page.goto(url)
  await page.getByLabel('Another folder').fill(parent)
  await page.getByRole('button', { name: 'Add this folder' }).click()
  await page.getByTitle('loopstitch', { exact: true }).click()
  await page.getByText('Only enrol', { exact: true }).click()
  await page.getByRole('button', { name: 'Enrol', exact: true }).click()
  await page.locator('.set-canvas').waitFor({ state: 'detached' })
  const state = await (await page.request.get(url + '/api/state')).json()
  assert.equal(state.projects[0].repos[0].path, repo)
  assert.deepEqual(state.active, [])

  await page.goto(url + '/#/backlog')
  await page.getByRole('button', { name: 'Add a request' }).click()
  const form = page.getByRole('dialog', { name: 'Add a request' })
  await form.getByText('Feature', { exact: true }).click()
  await form.getByLabel('In one line').fill('Save the current row')
  await form.getByRole('button', { name: 'Add request', exact: true }).click()
  await page.waitForURL('**/#/findings/**')
  await page.goto(url + '/#/backlog')
  await page.reload()
  const row = page.getByRole('listitem').filter({ hasText: 'Save the current row' })
  await row.getByRole('button', { name: /of 100/ }).click()
  for (const part of ['Impact', 'Evidence', 'Effort']) assert.match(await row.locator('dl').innerText(), new RegExp(part))

  // Point setup at the same checkout under a second name. It must not be offered twice.
  const alias = join(tmp, 'my projects alias')
  symlinkSync(parent, alias, 'junction')
  const other = process.platform === 'win32' ? alias.toUpperCase() : alias
  const settings = await page.request.patch(url + '/api/settings', { data: { folders: [other] } })
  assert.ok(settings.ok())
  assert.deepEqual(await (await page.request.get(url + '/api/discover')).json(), [])
  const duplicate = await page.request.post(url + '/api/projects', { data: { name: 'duplicate', repos: [join(other, 'loopstitch')], start: false } })
  assert.equal(duplicate.status(), 400)
  assert.match((await duplicate.json()).error, /already includes/)
})
