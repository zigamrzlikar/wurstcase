// Paths come from the server. Keep their original spelling when sending them back.
const windows = (p: string) => /^(?:[a-z]:[\\/]|\\\\)/i.test(p)
const key = (p: string) => (windows(p) ? p.replaceAll('\\', '/').toLowerCase() : p).replace(/\/+$/, '')

/** When both the parent and a subfolder are selected, show the repo under the closer one. */
export function folderOf(repo: string, folders: string[]): string | undefined {
  const path = key(repo)
  let best: string | undefined
  for (const folder of folders) {
    const root = key(folder)
    if ((path === root || path.startsWith(root + '/')) && (!best || root.length > key(best).length)) best = folder
  }
  return best
}

export const short = (p: string) => p.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, '~').replace(/^[a-z]:[\\/]Users[\\/][^\\/]+(?=[\\/]|$)/i, '~')

export function tail(p: string): string {
  const label = short(p), sep = windows(p) ? '\\' : '/'
  return label.length <= 22 ? label : '…' + sep + label.split(windows(p) ? /[\\/]/ : '/').slice(-2).join(sep)
}
