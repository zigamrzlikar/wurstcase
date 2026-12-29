/** Where things are, worked out from the address alone, so that the top bar and the pages agree on the project. */

/** The pages that can show one project alone. */
export const SCOPED = ['findings', 'tree', 'backlog', 'build', 'marketing']
/** One list of findings, seen three ways. */
export const LISTS = ['findings', 'tree', 'backlog']
/** The projects themselves: the table of all of them, the full map, and the workflow of one. */
export const CANVAS = ['p', 'projects', 'map']

/** One view of the findings, for the projects that are chosen. */
export const listPath = (view: string, projects = '') => projects ? `/${view}/${projects}` : `/${view}`
/** The projects a page says it is about. Null when the page does not say, and none when it is about all of them. */
export function chosenIn(page: string, id: string | undefined, known: string[]): string[] | null {
  if (page === 'p') return known.includes(id ?? '') ? [id!] : []
  if (SCOPED.includes(page)) return (id ?? '').split(',').filter(x => known.includes(x))
  return CANVAS.includes(page) ? [] : null
}
/** The same place for another project, or for all of them when none is given. Null when the place has no project of its own. */
export function sameFor(page: string, to: string, view?: string): string | null {
  if (CANVAS.includes(page)) return to ? `/p/${to}` : '/projects'
  if (page === 'marketing') return `/marketing/${to || 'all'}${view ? `/${view}` : ''}`
  return SCOPED.includes(page) ? listPath(page, to) : null
}
