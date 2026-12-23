/** Ready-made beginnings for each half of a workflow, from one step to everything. */
import { useEffect, useRef } from 'react'
import { presetOf, PRESETS, stepsOf, type Half, type Preset } from '../../server/presets.ts'
import type { Overview } from './api.ts'
import { Icon, iconOf } from './Icon.tsx'

const HEADS: Record<Half, { title: string; hint: string }> = { discover: { title: 'Discover', hint: 'How it finds out what to build' }, build: { title: 'Build', hint: 'What happens with the backlog' } }
/** The presets of one half. The one in use is marked. */
export function PresetList({ p, half, use }: { p: Overview; half: Half; use: (x: Preset) => void }) {
  const now = presetOf(p.workflow, half, p.suits)
  return <ul className="presets">{PRESETS.filter(x => x.half === half).map(x => { const steps = stepsOf(x, p.suits), on = x.id === now
    return <li key={x.id}><button type="button" aria-pressed={on} onClick={() => !on && use(x)}>
      <span className="preset-head"><b>{x.label}</b>{on && <span className="tag">In use</span>}<span className="preset-level" role="img" aria-label={`Does ${x.level} of 4`}>{[1, 2, 3, 4].map(n => <i key={n} className={n <= x.level ? 'on' : ''} />)}</span></span>
      <small>{x.hint}</small>
      {steps.length > 0 && <span className="preset-steps">{steps.map(s => <span key={s.id} className="glyph" title={s.title}><Icon name={iconOf(s)} size={13} /></span>)}<small>{steps.length} steps</small></span>}
    </button></li> })}</ul>
}
export function Presets({ p, half, close, use, undo, error }: { p: Overview; half: Half | 'both' | null; close: () => void; use: (x: Preset) => void; undo?: () => void; error: string }) {
  const dialog = useRef<HTMLDialogElement>(null), halves: Half[] = half === 'both' || !half ? ['discover', 'build'] : [half]
  useEffect(() => { const d = dialog.current!; if (half && !d.open) d.showModal(); if (!half && d.open) d.close() }, [half])
  return <dialog ref={dialog} className={`palette picker preset-box ${halves.length > 1 ? '' : 'one'}`} aria-label="Presets" onClose={close} onClick={e => e.target === dialog.current && close()}>
    <header className="picker-head"><span><h2>Start from a preset</h2><small>It takes the place of the steps in that half. You can change every step afterwards.</small></span><button className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>
    <div className="picker-body">{halves.map(h => <section key={h}><h3>{HEADS[h].title}</h3><small>{HEADS[h].hint}</small><PresetList p={p} half={h} use={use} /></section>)}</div>
    <footer className="preset-foot">{error ? <span className="error" role="alert">{error}</span> : <span />}<span className="buttons"><button disabled={!undo} onClick={undo}><Icon name="undo" size={14} />Undo</button><button className="primary" onClick={close}>Done</button></span></footer>
  </dialog>
}
