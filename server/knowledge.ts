import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { keptOut, knowledgeDir } from './places.ts'
import { crewNow } from './agents/index.ts'
import type { Project } from './types.ts'
import type { RepoIndex } from './discover.ts'

const START = '<!-- SOFTWARE_FACTORY:START -->', END = '<!-- SOFTWARE_FACTORY:END -->'
const read = (p: string) => { try { return readFileSync(p, 'utf8') } catch { return '' } }
const today = () => new Date().toLocaleDateString('sv')
/** Who wrote it. A page made from facts alone names no model. */
const by = (model?: string) => { const c = crewNow(); return `${c.agent}-${model ?? (c.model || 'usual')}` }
const save = (p: string, s: string) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s) }

export const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'

/** Reads what people already recorded, so the factory builds on it. */
export function readBundle(bundle: string | null): string {
  if (!bundle || !knowledgeDir()) return ''
  return ['project.md', 'architecture.md', 'operations.md'].map(f => read(join(knowledgeDir(), bundle, f))).filter(Boolean).join('\n\n').slice(0, 24_000)
}

export function replaceBlock(text: string, block: string) {
  const wrapped = `${START}\n${block}\n${END}`
  const a = text.indexOf(START), b = text.indexOf(END)
  return a >= 0 && b > a ? text.slice(0, a) + wrapped + text.slice(b + END.length) : `${text.trimEnd()}\n\n${wrapped}\n`
}

/** Puts an entry at the top of a newest-first log, joining today's section if there is one. */
export function addLogEntry(text: string, title: string, day: string, entry: string) {
  const base = text.trim() ? text : `# ${title} Log\n`
  const heading = `## ${day}`
  const lines = base.split('\n')
  const same = lines.findIndex(l => l.trim() === heading)
  if (same >= 0) { lines.splice(same + 1, 0, entry); return lines.join('\n') }
  const first = lines.findIndex(l => /^## \d{4}-/.test(l))
  if (first >= 0) { lines.splice(first, 0, heading, entry, ''); return lines.join('\n') }
  return `${base.trimEnd()}\n\n${heading}\n${entry}\n`
}

const page = (o: { type: string; title: string; description: string; tag: string; model?: string; repos: RepoIndex[]; body: string }) => `---
type: ${o.type}
title: ${JSON.stringify(o.title)}
description: ${JSON.stringify(o.description)}
tags:
  - wurstcase
  - ${o.tag}
  - draft
status: draft
managed_by: wurstcase
owner: unassigned
sensitivity: internal
generated:
  at: ${new Date().toISOString()}
  by: wurstcase/${by(o.model)}
sources:
${o.repos.map(r => `  - id: ${JSON.stringify(r.name)}\n    resource: ${JSON.stringify(r.path)}\n    title: ${JSON.stringify(`${r.name} on ${r.branch || 'no branch'} at ${r.head || 'no commit'}${r.uncommitted ? `, with ${r.uncommitted} uncommitted files` : ''}`)}`).join('\n')}
---

${o.body.trim()}
`

/**
 * Writes one factory page into the project's bundle, links it from the index and logs it.
 * Pages people wrote are never edited: the factory only touches its own files, its marked block and the log.
 */
export function writePage(project: Project, file: 'factory-overview.md' | 'factory-launch-plan.md', o: { type: string; title: string; description: string; tag: string; model?: string; repos: RepoIndex[]; body: string }): string | null {
  const { bundle } = project.config
  if (!bundle || !knowledgeDir() || project.repos.some(r => keptOut(r.name))) return null
  const dir = join(knowledgeDir(), bundle)
  if (!existsSync(join(dir, 'index.md'))) createBundle(project, o.repos, dir, bundle)
  const path = join(dir, file), isNew = !existsSync(path)
  save(path, page(o))
  const links = [['factory-overview.md', 'Factory overview'], ['factory-launch-plan.md', 'Launch plan']].filter(([f]) => existsSync(join(dir, f))).map(([f, t]) => `- [${t}](${f})`)
  save(join(dir, 'index.md'), replaceBlock(read(join(dir, 'index.md')), `Written by Wurstcase:\n${links.join('\n')}`))
  save(join(dir, 'log.md'), addLogEntry(read(join(dir, 'log.md')), project.name, today(),
    `- **${isNew ? 'Creation' : 'Update'}**: ${o.title} written by Wurstcase.\n  - Actor: wurstcase/${by(o.model)}\n  - Evidence: ${o.repos.map(r => `${r.path} at ${r.head || 'no commit'}`).join('; ')}\n  - Verification status: draft`))
  return path
}

function createBundle(project: Project, repos: RepoIndex[], dir: string, bundle: string) {
  save(join(dir, 'index.md'), `# ${project.name}\n\n- [Activity Log](log.md)\n\nComponent concepts:\n${repos.map(r => `- [${r.name}](components/${r.name}.md)`).join('\n')}\n`)
  for (const r of repos) save(join(dir, 'components', `${r.name}.md`), page({
    type: 'Component', title: r.name, description: `Draft component record for ${r.name}, from repository facts.`, tag: 'component', model: 'none', repos: [r],
    body: `# ${r.name}\n\n## Repository Metadata\n\n- Repository path: \`${r.path}\`\n- Active branch: ${r.branch || 'unknown'}\n- Latest commit: ${r.head || 'none'}\n- Languages: ${r.languages.map(l => l.name).join(', ') || 'unknown'}\n\n## Verification Notes\n\n- What is still draft: everything beyond the metadata above. See [the overview](../factory-overview.md).`,
  }))
  const catalog = join(knowledgeDir(), 'index.md'), text = read(catalog)
  if (text && !text.includes(`(/${bundle}/index.md)`)) save(catalog, `${text.trimEnd()}\n- [${project.name}](/${bundle}/index.md)\n`)
}
