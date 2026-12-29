import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, join, normalize } from 'node:path'
import { folders, keptOut, knowledgeDir } from './places.ts'
import type { Repo } from './types.ts'
import { findEach } from './each.ts'

export const git = (cwd: string, ...args: string[]): string => {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 }).trim() } catch { return '' }
}

const dirs = (path: string) => { try { return readdirSync(path, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules').map(d => d.name) } catch { return [] } }

/** Keep the chosen spelling for display, but identify a checkout the same way through aliases. */
export function repoKey(path: string): string {
  let real = normalize(path)
  try { real = realpathSync.native(path) } catch { /* An enrolled repo may be temporarily unavailable. */ }
  return process.platform === 'win32' ? real.toLowerCase() : real
}

/** Repositories in your project folders, up to two folders deep. A chosen folder may also be a repository itself. */
export async function findRepos(among?: string[]): Promise<Repo[]> {
  const roots = among ?? await folders()
  const found = new Map<string, Repo>()
  // Two folders on the list can hold the same project, and a link can lead to one.
  const add = (name: string, path: string) => { const key = repoKey(path); if (!found.has(key)) found.set(key, { name, path }) }
  for (const root of roots) {
    if (existsSync(join(root, '.git'))) { add(basename(root), root); continue }
    for (const name of dirs(root)) {
      const path = join(root, name)
      if (existsSync(join(path, '.git'))) { add(name, path); continue }
      for (const sub of dirs(path)) if (existsSync(join(path, sub, '.git'))) add(sub, join(path, sub))
    }
  }
  return [...found.values()]
}

/** Which knowledge bundle already describes a repository: the one with a component page of the same name. */
export async function bundleFor(repo: string, inside?: string): Promise<string | null> {
  const root = inside ?? await knowledgeDir()
  if (!root || await keptOut(repo)) return null
  return await findEach(dirs(root), async b => !b.startsWith('_') && !await keptOut(b) && existsSync(join(root, b, 'components', `${repo}.md`))) ?? null
}

const bundleTitle = async (bundle: string) => {
  try { return /^#\s+(.+)$/m.exec(readFileSync(join(await knowledgeDir(), bundle, 'index.md'), 'utf8'))?.[1].trim() ?? bundle } catch { return bundle }
}

export interface Candidate { name: string; bundle: string | null; repos: Repo[]; lastCommit: string; hasUi: boolean; keptOut: boolean }

/** Groups repositories into products using the knowledge base, so a frontend and its API are enrolled together. */
export async function discover(): Promise<Candidate[]> {
  const groups = new Map<string, Candidate>()
  for (const repo of await findRepos()) {
    const bundle = await bundleFor(repo.name)
    const c = groups.get(bundle ?? `repo:${repo.name}`) ?? { name: bundle ? await bundleTitle(bundle) : repo.name, bundle, repos: [], lastCommit: '', hasUi: false, keptOut: await keptOut(repo.name) }
    c.repos.push(repo)
    const last = git(repo.path, 'log', '-1', '--format=%cs')
    if (last > c.lastCommit) c.lastCommit = last
    c.hasUi ||= !!detectDev([repo])
    groups.set(bundle ?? `repo:${repo.name}`, c)
  }
  return [...groups.values()].sort((a, b) => b.lastCommit.localeCompare(a.lastCommit))
}

const readJson = (p: string) => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null } }
export const packageManager = (dir: string) => existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : existsSync(join(dir, 'bun.lock')) || existsSync(join(dir, 'bun.lockb')) ? 'bun' : 'npm'

/** The first repository with a web dev script. */
export function detectDev(repos: Repo[]): { devCommand: string; devRepo: string } | null {
  for (const r of repos) {
    const pkg = readJson(join(r.path, 'package.json'))
    const deps = { ...pkg?.dependencies, ...pkg?.devDependencies }
    if (pkg?.scripts?.dev && ['next', 'vite', 'nuxt', 'astro', '@sveltejs/kit', '@remix-run/dev', 'react-scripts', 'webpack-dev-server'].some(d => deps[d]))
      return { devCommand: `${packageManager(r.path)} run dev`, devRepo: r.path }
  }
  return null
}

export interface RepoIndex {
  name: string; path: string; branch: string; head: string; lastCommit: string; commits30d: number; uncommitted: number
  files: number; languages: { name: string; files: number }[]; stack: string[]; scripts: Record<string, string>
  tests: number; docs: string[]; ci: boolean; envNames: string[]; routes: string[]; largest: { path: string; kb: number }[]; recent: string[]
}

const LANG: Record<string, string> = { ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', vue: 'Vue', svelte: 'Svelte', py: 'Python', go: 'Go', rs: 'Rust', swift: 'Swift', kt: 'Kotlin', java: 'Java', php: 'PHP', rb: 'Ruby', cs: 'C#', css: 'CSS', scss: 'CSS', html: 'HTML', sql: 'SQL', md: 'Markdown', sh: 'Shell', tf: 'Terraform' }

/** Plain facts about a repository. No model involved, so this is free and exact. */
export function indexRepo(repo: Repo): RepoIndex {
  const p = repo.path
  const files = git(p, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(f => f && existsSync(join(p, f)))
  const langs = new Map<string, number>()
  for (const f of files) { const l = LANG[f.split('.').pop()!.toLowerCase()]; if (l) langs.set(l, (langs.get(l) ?? 0) + 1) }
  const pkg = readJson(join(p, 'package.json'))
  const stack = Object.keys({ ...pkg?.dependencies, ...pkg?.devDependencies }).filter(d => !d.startsWith('@types/'))
  for (const m of ['pyproject.toml', 'requirements.txt', 'go.mod', 'Cargo.toml', 'Package.swift', 'composer.json', 'Gemfile', 'Dockerfile', 'docker-compose.yml']) if (files.includes(m)) stack.push(m)
  const example = files.find(f => /^\.env\.(.*\.)?(example|sample|template)$|^\.env\.example$/.test(basename(f)) && !f.includes('/'))
  return {
    name: repo.name, path: p,
    branch: git(p, 'branch', '--show-current'), head: git(p, 'rev-parse', '--short', 'HEAD'),
    lastCommit: git(p, 'log', '-1', '--format=%cs'), commits30d: Number(git(p, 'rev-list', '--count', '--since=30.days', 'HEAD')) || 0,
    uncommitted: git(p, 'status', '--porcelain').split('\n').filter(Boolean).length,
    files: files.length,
    languages: [...langs].map(([name, n]) => ({ name, files: n })).sort((a, b) => b.files - a.files).slice(0, 6),
    stack: stack.slice(0, 40), scripts: pkg?.scripts ?? {},
    tests: files.filter(f => /(\.|_)(test|spec)\.|(^|\/)(tests?|__tests__)\//.test(f)).length,
    docs: files.filter(f => /\.mdx?$/.test(f)).slice(0, 40),
    ci: files.some(f => /^\.github\/workflows\/|bitbucket-pipelines\.yml|\.gitlab-ci\.yml/.test(f)),
    envNames: example ? readFileSync(join(p, example), 'utf8').split('\n').map(l => /^\s*([A-Z][A-Z0-9_]+)\s*=/.exec(l)?.[1]).filter((v): v is string => !!v) : [],
    routes: files.filter(f => /(^|\/)(app|pages)\/.*(page|route|index)\.(tsx?|jsx?|vue)$/.test(f)).slice(0, 80),
    largest: files.filter(f => LANG[f.split('.').pop()!]).map(f => ({ path: f, kb: Math.round(statSync(join(p, f)).size / 1024) })).sort((a, b) => b.kb - a.kb).slice(0, 8),
    recent: git(p, 'log', '-12', '--format=%cs %s').split('\n').filter(Boolean),
  }
}
