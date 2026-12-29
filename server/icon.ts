import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { git } from './discover.ts'
import { perWorkspace } from './scope.ts'
import type { Project } from './types.ts'

const icons = perWorkspace(() => new Map<string, string | null>())
/** The product's own logo, if a repository has one. */
export function iconPath(p: Project): string | null {
  const cache = icons()
  if (!cache.has(p.id)) {
    const files = p.repos.flatMap(r => git(r.path, 'ls-files', '-co', '--exclude-standard').split('\n').map(f => ({ f, full: join(r.path, f) })))
    const rank = ({ f }: { f: string }) => /(^|\/)(src\/)?app\/(icon|apple-icon)\.(svg|png)$/.test(f) ? 0 : /logo-icon\.(png|svg|webp)$/.test(f) ? 1 : /^public\/(favicon|icon)\.svg$/.test(f) ? 2 : /^public\/[^/]*logo\.(svg|png|webp)$/.test(f) ? 3 : /^(public|src\/app|app|static)\/(favicon|icon|apple-touch-icon)[^/]*\.(png|svg|ico)$/.test(f) ? 4 : 9
    cache.set(p.id, files.filter(x => rank(x) < 9 && existsSync(x.full)).sort((a, b) => rank(a) - rank(b))[0]?.full ?? null)
  }
  return cache.get(p.id)!
}
