/** The bar at the top: one switch for the project, five places in the order the work goes, and the rest as small buttons. */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { go, type Overview, type State } from './api.ts'
import { Logo } from './brand.tsx'
import { Icon } from './Icon.tsx'
import { howMany, needsOf } from './needs.ts'
import { CANVAS, chosenIn, LISTS, listPath, sameFor } from './paths.ts'

/** A vote and a direction review are things to answer, so they belong to the inbox. */
const INBOX = ['', 'votes', 'vote', 'direction']
const waits = (p: Overview) => needsOf(p).length + p.build.review + p.build.plan + p.build.asked + p.stuck + p.pulls
const kept = { get: () => { try { return sessionStorage.getItem('scope') ?? '' } catch { return '' } }, set: (id: string) => { try { sessionStorage.setItem('scope', id) } catch { /* A browser that keeps nothing still works, it only forgets the project on the inbox. */ } } }

export interface Scope { /** The one project everything is about, if it is exactly one. */ one?: Overview; /** The projects the page shows. None means all of them. */ ids: string[]; /** Chooses one project, or all with nothing. */ set: (id: string) => void }
/** The project everything is about. A page that names projects in its address sets it. A page that names none, such as the inbox, keeps the last one. */
export function useScope(page: string, id: string | undefined, view: string | undefined, s: State | null | undefined): Scope {
  const [last, setLast] = useState(kept.get), said = s ? chosenIn(page, id, s.projects.map(p => p.id)) : null
  const ids = said ?? (s?.projects.some(p => p.id === last) ? [last] : []), now = ids.length === 1 ? ids[0] : ''
  useEffect(() => { if (said && now !== last) { setLast(now); kept.set(now) } }, [said !== null, now, last])
  return { ids, one: now ? s?.projects.find(p => p.id === now) : undefined, set: to => { setLast(to); kept.set(to); const path = sameFor(page, to, view); if (path) go(path) } }
}

/** Picks all projects or one. Every place follows it. */
function Switch({ projects, scope }: { projects: Overview[]; scope: Scope }) {
  const [open, setOpen] = useState(false), [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null), rows = [undefined, ...projects]
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', away); return () => removeEventListener('pointerdown', away)
  }, [open])
  useEffect(() => { if (open) list.current?.focus() }, [open])
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at])
  const close = () => { setOpen(false); button.current?.focus() }, pick = (p?: Overview) => { close(); scope.set(p?.id ?? '') }
  const keys = (e: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (move) { e.preventDefault(); setAt((at + move + rows.length) % rows.length) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(rows[at]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
  }
  const shown = scope.ids.length > 1 ? projects.filter(p => scope.ids.includes(p.id)) : scope.one ? [scope.one] : projects
  return <div className="pp scope" ref={box} onBlur={e => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false) }}>
    <button ref={button} type="button" className="pp-button" aria-haspopup="listbox" aria-expanded={open} aria-label={`Project: ${scope.one?.name ?? (scope.ids.length ? `${scope.ids.length} projects` : 'all')}`} onClick={() => { setOpen(!open); setAt(Math.max(0, rows.findIndex(p => p?.id === scope.one?.id))) }}>
      <span className="pp-logos">{shown.slice(0, 3).map(p => <Logo key={p.id} p={p} size={22} />)}</span><span className="pp-name">{scope.one?.name ?? (scope.ids.length ? `${scope.ids.length} projects` : 'All projects')}</span><Icon name="right" size={13} /></button>
    {open && <div className="pp-menu"><ul ref={list} role="listbox" aria-label="Project" tabIndex={-1} aria-activedescendant={`scope-${at}`} onKeyDown={keys}>{rows.map((p, i) => { const on = p ? p.id === scope.one?.id : !scope.ids.length, n = p ? waits(p) : 0
      return <li key={p?.id ?? ''} id={`scope-${i}`} role="option" aria-selected={on} className={i === at ? 'at' : ''} onPointerMove={() => setAt(i)} onClick={() => pick(p)}>
        {p ? <Logo p={p} size={26} /> : <span className="glyph"><Icon name="index" size={14} /></span>}<b>{p?.name ?? 'All projects'}</b>{n > 0 && <span className="scope-waits">{n} {n === 1 ? 'waits' : 'wait'}</span>}{on && <Icon name="check" size={14} />}</li> })}</ul></div>}
  </div>
}

export function Top({ s, page, scope, search }: { s: State | null | undefined; page: string; scope: Scope; search: () => void }) {
  const chosen = scope.ids.join(','), all = scope.one ? [scope.one] : scope.ids.length ? s?.projects.filter(p => scope.ids.includes(p.id)) ?? [] : s?.projects ?? []
  const fresh = all.reduce((n, p) => n + p.counts.new, 0), running = s?.active.filter(r => r.status === 'running').length ?? 0
  const tab = (href: string, label: string, on: boolean, n = 0) => <a href={`#${href}`} aria-current={on ? 'page' : undefined}>{label}{n > 0 && <span>{n}</span>}</a>
  return <header className={`top ${page === 'p' || page === 'map' ? '' : 'solid'}`}>
    <div className="where float"><a className="brand" href="#/"><img src="/logo.png" alt="" width="34" height="22" /><b className="name">Wurstcase</b></a>{s && s.projects.length > 0 && <Switch projects={s.projects} scope={scope} />}</div>
    <nav className="float" aria-label="Main">
      {tab('/', 'Inbox', INBOX.includes(page), s ? howMany(s) : 0)}
      {tab(scope.one ? `/p/${scope.one.id}` : '/projects', scope.one ? 'Workflow' : 'Projects', CANVAS.includes(page))}
      {tab(listPath('findings', chosen), 'Findings', LISTS.includes(page), fresh)}
      {tab(listPath('build', chosen), 'Build', page === 'build')}
      {tab(listPath('marketing', chosen), 'Marketing', page === 'marketing')}
    </nav>
    <div className="tools">
      <button className="find float" onClick={search} aria-label="Search"><Icon name="search" /><kbd>⌘K</kbd></button>
      <a className="icon-button tool" href="#/activity" aria-label={running ? `Activity, ${running} running` : 'Activity'} title="Activity" aria-current={page === 'activity' ? 'page' : undefined}><Icon name="clock" />{running > 0 && <span>{running}</span>}</a>
      <a className="icon-button tool" href="#/settings" aria-label="Settings" title="Settings" aria-current={page === 'settings' ? 'page' : undefined}><Icon name="settings" /></a>
      <a className="button add" href="#/enrol" title="Enrol a project"><Icon name="plus" /><span>Project</span></a>
    </div>
  </header>
}
