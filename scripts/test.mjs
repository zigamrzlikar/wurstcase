import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// cmd.exe passes single quotes through literally. Node can report a green run with zero tests.
const files = readdirSync('test').filter(file => file.endsWith('.test.ts')).map(file => join('test', file))
if (!files.length) throw new Error('No test files found')
if (!existsSync('dist/index.html')) await (await import('vite')).build({ logLevel: 'error' })
const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
