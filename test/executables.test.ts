import './setup.ts'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { say } from '../server/agents/shared.ts'
import { executable, locate } from '../server/config.ts'

function tools(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'Wurstcase tools '))
  const path = process.env.PATH!
  process.env.PATH = (process.platform === 'win32' ? `"${dir}"` : dir) + delimiter + path
  t.after(() => { process.env.PATH = path; rmSync(dir, { recursive: true, force: true }) })
  return dir
}

test('lookup prefers the native executable over an npm shim or a Unix launcher on Windows', t => {
  const dir = tools(t), base = join(dir, 'codex')
  writeFileSync(base, '#!/bin/sh\n', { mode: 0o755 })
  writeFileSync(base + '.exe', '')
  writeFileSync(base + '.cmd', '"%dp0%\\other.exe" %*')
  writeFileSync(join(dir, 'other.exe'), '')
  assert.equal(locate('codex'), process.platform === 'win32' ? base + '.exe' : base)
  assert.ok(locate('git'))
})

for (const [agent, cli] of [['claude', '@anthropic-ai/claude-code/cli.js'], ['codex', '@openai/codex/bin/codex.js']] as const) {
  test(`${agent} works with only an npm .cmd shim and passes shell metacharacters literally`, async t => {
    const dir = tools(t), shim = join(dir, agent + '.cmd'), entry = join(dir, 'node_modules', cli)
    mkdirSync(dirname(entry), { recursive: true })
    writeFileSync(entry, `
      const args = process.argv.slice(2)
      if (args[0] === '--cloud') console.log(JSON.stringify(args))
      else {
        let prompt = ''
        process.stdin.setEncoding('utf8').on('data', chunk => prompt += chunk)
        process.stdin.on('end', () => console.log(JSON.stringify(args[0] === 'exec'
          ? { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({prompt}) } }
          : { type: 'result', structured_output: {prompt} })))
      }
    `)
    writeFileSync(shim, `@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n)\r\n"%_prog%"  "%dp0%\\node_modules\\${cli.replaceAll('/', '\\')}" %*\r\n`)
    const bin = process.platform === 'win32' ? locate(agent)! : shim
    if (process.platform === 'win32') assert.equal(bin, entry)
    const prompt = 'a "quoted" prompt\n& %PATH% | $HOME > example'
    const args = ['--cloud', prompt, 'C:\\folder with spaces\\', '']
    const answer = await say(bin, args)
    assert.ok(answer.ok, answer.out)
    assert.deepEqual(JSON.parse(answer.out), args)
    const { AGENTS } = await import('../server/agents/index.ts')
    const result = await AGENTS[agent].run(bin, {
      cwd: dir, prompt, system: 'Return the prompt', schema: {}, tools: [],
      signal: new AbortController().signal, onEvent: () => {},
    }, { crew: { agent, model: '', effort: '' }, maxCost: 1 })
    assert.deepEqual(result.output, { prompt })
  })
}

test('direct JavaScript overrides run through Node and unsupported batch scripts fail closed', t => {
  const dir = tools(t), shim = join(dir, 'custom.cmd')
  writeFileSync(shim, '@echo %*')
  assert.throws(() => executable(shim, []), /entry point/)
  const file = join(dir, 'fake gh.cjs')
  assert.deepEqual(executable(file, ['auth', 'status']), [process.execPath, [file, 'auth', 'status']])
  const exe = join(dir, 'native.exe')
  writeFileSync(exe, '')
  writeFileSync(shim, '"%~dp0native.exe" %*')
  assert.deepEqual(executable(shim, ['--help']), [exe, ['--help']])
})
