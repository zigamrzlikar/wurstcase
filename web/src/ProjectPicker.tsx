import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Overview } from './api.ts'
import { Logo } from './brand.tsx'
import { Icon } from './Icon.tsx'

/** Picks projects by logo and name. No choice means all of them; with `one` it always holds exactly one. */
export function ProjectPicker({ projects, value, onChange, count, one, label = 'Projects' }: { projects: Overview[]; value: string[]; onChange: (ids: string[]) => void; count?: (p: Overview) => number; one?: boolean; label?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null), id = useId()
  const chosen = projects.filter(p => value.includes(p.id)), shown = projects.filter(p => p.name.toLowerCase().includes(q.trim().toLowerCase()))
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', away); return () => removeEventListener('pointerdown', away)
  }, [open])
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [at])
  const close = () => { setOpen(false); button.current?.focus() }
  const pick = (p: Overview) => {
    if (one) { onChange([p.id]); return close() }
    const next = value.includes(p.id) ? value.filter(x => x !== p.id) : [...value, p.id]
    onChange(next.length === projects.length ? [] : projects.filter(x => next.includes(x.id)).map(x => x.id))
  }
  const keys = (e: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (move && shown.length) { e.preventDefault(); setAt((at + move + shown.length) % shown.length) }
    else if (e.key === 'Enter' && shown[at]) { e.preventDefault(); pick(shown[at]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
  }
  return <div className="pp" ref={box} onBlur={e => { if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false) }}>
    <button ref={button} type="button" className={`pp-button ${chosen.length && !one ? 'on' : ''}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${chosen.length ? chosen.map(p => p.name).join(', ') : 'all'}`} onClick={() => { setOpen(!open); setQ(''); setAt(Math.max(0, one ? projects.findIndex(p => p.id === value[0]) : 0)) }}>
      <span className="pp-logos">{(chosen.length ? chosen : projects).slice(0, 3).map(p => <Logo key={p.id} p={p} size={22} />)}</span>
      <span className="pp-name">{!chosen.length ? 'All projects' : chosen.length === 1 ? chosen[0].name : `${chosen.length} projects`}</span><Icon name="right" size={13} /></button>
    {/* Pressing an option must not move the focus: inside a dialog that would close the list before the click. */}
    {open && <div className="pp-menu" onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault() }}>
      <label className="search"><Icon name="search" /><input autoFocus role="combobox" aria-expanded aria-controls={id} aria-activedescendant={shown[at] ? `${id}-${shown[at].id}` : undefined} aria-label="Search projects" placeholder="Search projects" value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={keys} /></label>
      <ul ref={list} id={id} role="listbox" aria-label={label} aria-multiselectable={!one}>{shown.map((p, i) => { const on = value.includes(p.id); return <li key={p.id} id={`${id}-${p.id}`} role="option" aria-selected={on} className={i === at ? 'at' : ''} onPointerMove={() => setAt(i)} onClick={() => pick(p)}>
        {!one && <i className="pp-box">{on && <Icon name="check" size={12} />}</i>}<Logo p={p} size={26} /><b>{p.name}</b>{count && <span>{count(p)}</span>}{one && on && <Icon name="check" size={14} />}</li> })}</ul>
      {!shown.length && <p className="muted">No project matches.</p>}
      {!one && <footer><small>{chosen.length ? `${chosen.length} of ${projects.length} chosen` : 'Showing all projects'}</small><button type="button" className="small" disabled={!chosen.length} onClick={() => onChange([])}>Show all</button><button type="button" className="small primary" onClick={close}>Done</button></footer>}
    </div>}
  </div>
}
