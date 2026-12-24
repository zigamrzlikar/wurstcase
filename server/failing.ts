/** A bug is shown by a test before it is fixed. Which tests can do that, and how to read what one says. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Finding, ShownBy } from './types.ts'

export const none = (why: string): ShownBy => ({ result: 'none', repo: '', file: '', command: '', why })
export const isTestFile = (file: string) => /^[\w@.()[\]/+-]+$/.test(file) && !file.split('/').includes('..') && /(\.(test|spec)|\/__tests__\/.*)\.[cm]?[jt]sx?$/.test(`/${file}`)

/** Why nobody asks for a failing test here, or null when an agent has to try. */
export function noTestFor(f: Pick<Finding, 'kind'>): string | null {
  if (f.kind === 'bug' || f.kind === 'ux') return null
  return f.kind === 'ui' ? 'This is about how it looks, which a test cannot judge. The persona who tries it again can.' : 'This is not a bug, so there is nothing that fails today.'
}

/** How to run one test file on its own, or null when the project has no runner that can. Windows knows only double quotes. */
export function testCommand(dir: string, file: string): string | null {
  const path = join(dir, 'package.json')
  if (!existsSync(path)) return null
  const script = String(JSON.parse(readFileSync(path, 'utf8')).scripts?.test ?? '')
  if (/[;&|]/.test(script)) return null
  if (/(^|\s)jest(\s|$)/.test(script)) return `npm run test -- --runTestsByPath "${file}"`
  if (/(^|\s)vitest(\s|$)/.test(script)) return `npm run test -- "${file}"`
  // Without the files the script names, only this one runs.
  if (/(^|\s)node\s(.*\s)?--test(\s|$)/.test(script)) return `${script.split(/\s+/).filter(w => !/\*|\.(test|spec)\./.test(w)).join(' ')} "${file}"`
  return null
}

/** A test that could not start also ends with an error, and that says nothing about the problem. */
export function failedAsTest(output: string): boolean {
  if (/Cannot find (module|package)|Could not locate module|Failed to resolve import|ERR_MODULE_NOT_FOUND|SyntaxError|does not provide an export|Test suite failed to run|command not found/.test(output)) return false
  return /^\s*Tests:?\s+.*\b[1-9]\d* failed/m.test(output) || /^(#|ℹ) fail [1-9]/m.test(output)
}

export const testText = (t: ShownBy) => t.result === 'shown' ? `\`${t.file}\` in ${t.repo} fails without this change and passes with it. ${t.why}` : `No test shows this problem. ${t.why}`
