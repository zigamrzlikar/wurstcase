import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Points the factory at throwaway folders. Import this before anything from server/. */
export const tmp = mkdtempSync(join(tmpdir(), 'factory-test-'))
process.env.FACTORY_DATA = join(tmp, 'data')
process.env.FACTORY_KNOWLEDGE = join(tmp, 'knowledge')
process.env.FACTORY_PROJECTS = join(tmp, 'projects')
process.env.FACTORY_QUIET = '1'
/** No test may use the Codex you are signed in to. */
process.env.FACTORY_CODEX = join(tmp, 'no codex')

/** Stand-in programs run through Node on every platform, including when the path contains spaces. */
export function fakeCli(tool: 'CLAUDE' | 'GH', source: string) {
  const script = join(tmp, `fake ${tool}.cjs`)
  writeFileSync(script, source)
  process.env[`FACTORY_${tool}`] = script
}

mkdirSync(join(tmp, 'projects/shop-web'), { recursive: true })
mkdirSync(join(tmp, 'knowledge/shop/components'), { recursive: true })
writeFileSync(join(tmp, 'knowledge/index.md'), '# Projects\n\n- [Shop](/shop/index.md)\n')
writeFileSync(join(tmp, 'knowledge/shop/index.md'), '# Shop\n\n- [Project](project.md)\n')
writeFileSync(join(tmp, 'knowledge/shop/project.md'), 'Written by a person\n')
writeFileSync(join(tmp, 'knowledge/shop/log.md'), '# Shop Log\n\n## 2026-01-02\n- **Creation**: by hand\n')
writeFileSync(join(tmp, 'knowledge/shop/components/shop-web.md'), 'x')
/** An add-on as a user would write one: a product with three plans, and a tool that requests come from. */
mkdirSync(join(tmp, 'data/addons'), { recursive: true })
writeFileSync(join(tmp, 'data/addons/shop.ts'), `export default () => ({
  testbed: { repo: 'shop-app', tiers: [{ id: 'free', label: 'Free' }, { id: 'pro', label: 'Pro' }, { id: 'team', label: 'Team' }], start: async () => { throw new Error('Not in tests') } },
  source: { type: 'desk', label: 'Desk', path: '/desk', at: 'https://…', url: 'The address of your desk', key: 'Access token', hint: 'Made in Desk',
    async read(f: any, ask: any, { get, text, kindOf }: any) {
      const b = await get(f.url + '?product=' + ask.product + '&most=' + ask.most, { headers: { authorization: 'Bearer ' + f.token } })
      return b.topics.map((t: any) => ({ key: text(t.id, 100), title: t.title, text: t.said, kind: kindOf(t.type), severity: t.people >= 20 ? 'high' : 'low', url: null, state: null, people: t.people }))
    } } })`)
writeFileSync(join(tmp, 'data/addons/torn.ts'), 'export default () => { throw new Error("no such thing") }')
