/** Your say in which similar products are compared: add, keep or reject. */
import { useState } from 'react'
import { sayOf, type Named } from '../../server/rivals.ts'
import { api, type Overview } from './api.ts'
import { Icon } from './Icon.tsx'
import { Act } from './ui.tsx'

export const say = (p: Overview, r: Named, what: 'in' | 'out' | null) => api('POST', `/projects/${p.id}/rivals`, { name: r.name, url: r.url ?? '', say: what })
/** Choices the newest research does not know about yet. */
export const waiting = (p: Overview, since: number | null | undefined) => p.config.rivals.filter(c => c.at > (since ?? 0))

/** The two choices for one product. Pressing the chosen one takes it back. */
export function RivalActs({ p, r, listed = true }: { p: Overview; r: Named; /** It is in the comparison now. */ listed?: boolean }) {
  const now = sayOf(p.config.rivals, r)
  return <span className="hf-acts" role="group" aria-label={`Your choice for ${r.name}`}>
    <Act className="small" aria-pressed={now === 'in'} title={now === 'in' ? 'Press again to leave it to the agent' : 'Compare it in every run'} run={() => say(p, r, now === 'in' ? null : 'in')}><Icon name={now === 'in' || listed ? 'check' : 'plus'} size={13} />{listed ? now === 'in' ? 'Kept' : 'Keep' : now === 'in' ? 'Added' : 'Add'}</Act>
    <Act className="small" aria-pressed={now === 'out'} title={now === 'out' ? 'Press again to allow it' : 'Leave it out of every run'} run={() => say(p, r, now === 'out' ? null : 'out')}><Icon name="close" size={12} />{now === 'out' ? 'Rejected' : 'Reject'}</Act>
  </span>
}

export function AddRival({ p }: { p: Overview }) {
  const [v, set] = useState('')
  const add = async () => { await say(p, { name: v }, 'in'); set('') }
  return <form className="hf-add" onSubmit={e => { e.preventDefault(); e.currentTarget.querySelector('button')?.click() }}>
    <input aria-label="Name or address of a competitor" placeholder="Name or address" maxLength={200} value={v} onChange={e => set(e.target.value)} />
    <Act className="primary" type="button" disabled={!v.trim()} run={add}><Icon name="plus" size={14} />Add competitor</Act>
  </form>
}
