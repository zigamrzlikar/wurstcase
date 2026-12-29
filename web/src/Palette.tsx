import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, go, type Overview } from './api.ts'
import { Face, Logo } from './brand.tsx'
import { Icon, iconOf } from './Icon.tsx'
import { noteOf } from './steps.ts'

type Item = { key: string; label: string; hint: string; mark?: ReactNode; run: () => unknown }
function items(projects: Overview[]): Item[] {
  const to = (path: string) => () => go(path)
  return [
    ...projects.map(p => ({ key: p.id, label: p.name, hint: p.oneLiner ?? 'Project', mark: <Logo p={p} size={26} />, run: to(`/p/${p.id}`) })),
    { key: 'flow', label: 'All projects', hint: 'Flow', run: to('/') }, { key: 'findings', label: 'Discover', hint: 'Findings to decide on', run: to('/findings') }, { key: 'build', label: 'Build', hint: 'Requests, agents at work and changes to review', run: to('/build') },
    { key: 'votes', label: 'Votes', hint: 'Choose between designs', run: to('/votes') }, { key: 'direction', label: 'Direction', hint: 'Whether these are the right products', run: to('/direction') }, { key: 'marketing', label: 'Marketing', hint: 'Pieces to answer, library, plan and markets', run: to('/marketing') }, { key: 'activity', label: 'Activity', hint: 'Every job so far', run: to('/activity') }, { key: 'settings', label: 'Settings', hint: 'Linear, messages, voters, schedule and agent', run: to('/settings') }, { key: 'enrol', label: 'Enrol a project', hint: 'Add one from your folders', run: to('/enrol') },
    ...projects.flatMap(p => [
      ...p.votes.map(v => ({ key: `vote${v.id}`, label: v.title, hint: v.status === 'making' ? 'Designs are being drawn' : 'Compare designs', mark: <span className="glyph"><Icon name="vote" size={14} /></span>, run: to(`/vote/${v.id}`) })),
      ...p.workflow.steps.map(x => ({ key: `${p.id}/${x.id}`, label: `${p.name}: ${x.title}`, hint: noteOf(p, x), mark: <span className="glyph"><Icon name={iconOf(x)} size={14} /></span>, run: to(`/p/${p.id}/${x.id}`) })),
      { key: `${p.id}!findings`, label: `Findings of ${p.name}`, hint: `${p.counts.new} to review`, run: to(`/findings/${p.id}`) },
      { key: `${p.id}!direction`, label: `Direction of ${p.name}`, hint: p.config.direction?.title ?? 'Is this the right product?', run: to(`/direction/${p.course.review && p.course.review.status !== 'stopped' ? p.course.review.id : p.id}`) },
      { key: `${p.id}!marketing`, label: `Marketing of ${p.name}`, hint: 'What waits, and the plan', run: to(`/marketing/${p.id}`) },
      { key: `${p.id}!build`, label: `Build for ${p.name}`, hint: `${p.build.review} to review`, run: to(`/build/${p.id}`) },
      { key: `${p.id}!flow`, label: `Run the workflow of ${p.name}`, hint: 'Run', run: async () => { await api('POST', `/projects/${p.id}/flow`); go(`/p/${p.id}`) } },
      ...p.config.personas.map(x => ({ key: `${p.id}/${x.id}`, label: `${x.name}, ${x.role}`, hint: p.name, mark: <Face persona={x} />, run: to(`/p/${p.id}/persona-${x.id}`) })),
      { key: `${p.id}!personas`, label: `Send all personas to ${p.name}`, hint: 'Run', run: async () => { await api('POST', `/projects/${p.id}/run`, { kind: 'persona' }); go(`/p/${p.id}`) } },
    ]),
  ]
}

export function Palette({ projects, open, close }: { projects: Overview[]; open: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [at, setAt] = useState(0), [error, setError] = useState('')
  useEffect(() => { const d = dialog.current!; if (open && !d.open) { setQ(''); setAt(0); setError(''); d.showModal() } if (!open && d.open) d.close() }, [open])
  const all = useMemo(() => items(projects), [projects])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = all.filter(i => words.every(w => `${i.label} ${i.hint}`.toLowerCase().includes(w))).slice(0, 9)
  const pick = async (i?: Item) => { if (!i) return; try { await i.run(); close() } catch (e) { setError((e as Error).message) } }
  return <dialog ref={dialog} className="palette" aria-label="Search" onClose={close} onClick={e => e.target === dialog.current && close()}>
    <input autoFocus role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={shown[at] ? `palette-${at}` : undefined} aria-label="Search projects, steps and people" placeholder="Search projects, steps and people" value={q} onChange={e => { setQ(e.target.value); setAt(0) }}
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, shown.length - 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) } if (e.key === 'Enter') void pick(shown[at]) }} />
    <ul id="palette-list" role="listbox">{shown.map((i, n) => <li key={i.key} id={`palette-${n}`} role="option" aria-selected={n === at} onMouseMove={() => setAt(n)} onClick={() => pick(i)}><span className="palette-mark">{i.mark}</span><b>{i.label}</b><small>{i.hint}</small></li>)}{!shown.length && <li className="muted">Nothing matches.</li>}</ul>
    {error && <p className="error">{error}</p>}
  </dialog>
}
