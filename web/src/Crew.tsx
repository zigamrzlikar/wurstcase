/** Who does a job: choosing the agent, its model and how hard it thinks, and opening what it did in its own program. */
import { createContext, useContext, useState, type ReactNode } from 'react'
import { AGENT_NAMES, crew, crewFor, crewText, EFFORT_NAMES, EFFORTS, type Crew, type Model } from '../../server/agents/crew.ts'
import { api, useLive, type AgentId, type OpenAt, type RunDetail, type Settings, type Shown } from './api.ts'
import { Icon } from './Icon.tsx'
import { Act } from './ui.tsx'

/** The settings, for the parts of a page that need to say who will do something. */
export const SettingsNow = createContext<Settings | null>(null)
type Models = Record<AgentId, Model[]>
const useModels = () => useLive<Models>('/models').data
export interface Over { agent: AgentId | ''; model: string; effort: string }

/** The sign of an agent, with how it stands. */
export const AgentMark = ({ id, state }: { id: AgentId; state?: string }) => <span className={`agent-mark ${id} ${state ?? ''}`} aria-hidden>{id === 'claude' ? 'Cl' : 'Cx'}</span>
/** Who would do it, in one line. */
export function CrewTag({ of, plain }: { of: Crew; plain?: boolean }) {
  const models = useModels()?.[of.agent]
  return <span className={`crew-tag ${plain ? 'plain' : ''}`} title={`${AGENT_NAMES[of.agent]}, ${crewText(of, models)}`}><AgentMark id={of.agent} /><b>{AGENT_NAMES[of.agent]}</b><span>{crewText(of, models)}</span></span>
}
/** Agent, model and effort. With `inherit`, each can be left to what holds otherwise. */
export function CrewFields({ value, base, inherit, save, disabled }: { value: Over; base: Crew; inherit?: string; save: (v: Over) => void; disabled?: AgentId[] }) {
  const all = useModels(), now = crew(base, value), same = now.agent === base.agent, models = all?.[now.agent] ?? [], rest = crew(base, { agent: value.agent })
  const label = (id: string) => models.find(m => m.id === id)?.label ?? id, first = models.find(m => m.first)?.label
  const model = models.find(m => now.model ? m.id === now.model : m.first), efforts = model?.efforts.length ? EFFORTS.filter(e => model.efforts.includes(e)) : EFFORTS.slice(0, 4)
  const left = inherit && same ? inherit : 'Usual', usual = rest.model ? label(rest.model) : first
  return <div className="crew-fields">
    <div className="crew-field"><span>Agent</span><div className="seg" role="radiogroup" aria-label="Agent">
      {inherit && <button type="button" role="radio" aria-checked={!value.agent} onClick={() => save({ agent: '', model: '', effort: '' })}>{inherit}</button>}
      {(['claude', 'codex'] as const).map(a => <button type="button" key={a} role="radio" aria-checked={inherit ? value.agent === a : now.agent === a} disabled={disabled?.includes(a)} title={disabled?.includes(a) ? 'Not installed' : undefined} onClick={() => save({ agent: a, model: '', effort: '' })}>{AGENT_NAMES[a]}</button>)}</div></div>
    <label className="crew-field"><span>Model</span><select value={value.model && now.model === value.model ? value.model : ''} onChange={e => save({ ...value, model: e.target.value, effort: '' })}>
      <option value="">{left}{usual ? ` (${usual})` : ''}</option>
      {value.model && now.model === value.model && !models.some(m => m.id === value.model) && <option value={value.model}>{value.model}</option>}
      {models.map(m => <option key={m.id} value={m.id}>{m.hint ? `${m.label}: ${m.hint}` : m.label}</option>)}</select></label>
    <div className="crew-field"><span>Effort</span><div className="seg" role="radiogroup" aria-label="Effort">
      <button type="button" role="radio" aria-checked={!value.effort} title={rest.effort ? EFFORT_NAMES[rest.effort] : 'What the model takes by itself'} onClick={() => save({ ...value, effort: '' })}>{left}</button>
      {efforts.map(e => <button type="button" key={e} role="radio" aria-checked={value.effort === e} onClick={() => save({ ...value, effort: e })}>{EFFORT_NAMES[e]}</button>)}</div></div>
  </div>
}

/** The two halves of the factory side by side, each with its own agent. */
export function Crews({ s, missing }: { s: Settings; missing: AgentId[] }) {
  const own = crewFor(s, false), set = (patch: object) => void api('PATCH', '/settings', patch)
  const card = (title: string, icon: 'search' | 'fix', text: string, who: Crew, fields: ReactNode) => <section className="crew-card"><header><span className="glyph"><Icon name={icon} size={14} /></span><span><h3>{title}</h3><small>{text}</small></span></header>{fields}<footer><CrewTag of={who} /></footer></section>
  return <div className="crew-cards">
    {card('Discover', 'search', 'Finds out what to build', own, <CrewFields value={{ agent: own.agent, model: s.model, effort: s.effort }} base={{ agent: own.agent, model: '', effort: '' }} disabled={missing} save={set} />)}
    {card('Build', 'fix', 'Works on what you decided', crewFor(s, true), <CrewFields value={s.build} base={own} inherit="As Discover" disabled={missing} save={build => set({ build })} />)}
  </div>
}

const APP: Record<AgentId, string> = { claude: 'Claude app', codex: 'Codex app' }
function One({ run, t, i, many }: { run: number; t: Shown; i: number; many: boolean }) {
  const [copied, set] = useState(false), open = (place: OpenAt) => () => api('POST', `/runs/${run}/open`, { thread: i, place })
  return <li><CrewTag of={t} />{many && <small>{i + 1}</small>}
    {t.command ? <span className="open-acts">{t.places.includes('app') && <Act className="small" run={open('app')}><Icon name="out" size={13} />{APP[t.agent]}</Act>}{t.places.includes('terminal') && <Act className="small" run={open('terminal')}>Terminal</Act>}
      <button className="small" title={t.command} onClick={async () => { await navigator.clipboard.writeText(t.command!); set(true); setTimeout(() => set(false), 1800) }}>{copied ? 'Copied' : 'Copy command'}</button></span>
      : <small>Not saved: it used a test sign-in, or ended before it began</small>}</li>
}
/** The conversations of a job, to read in full and go on with in Claude Code or Codex. */
export function OpenRun({ r }: { r: Pick<RunDetail, 'id' | 'status' | 'threads'> }) {
  if (!r.threads.length) return null
  const going = r.status === 'running' || r.status === 'queued'
  return <section className="open-run"><h4>{going ? 'Who is working' : 'Open the whole conversation and go on from there'}</h4>
    {going ? <><CrewTag of={r.threads.at(-1)!} /><small>You can open it in {AGENT_NAMES[r.threads.at(-1)!.agent]} as soon as it ends.</small></> : <ul>{r.threads.map((t, i) => <One key={t.at} run={r.id} t={t} i={i} many={r.threads.length > 1} />)}</ul>}</section>
}
export function OpenById({ id }: { id: number }) { const { data } = useLive<RunDetail>(`/runs/${id}`); return data && <OpenRun r={data} /> }

/** Starts work on one finding, with who does it beside the button. */
export function StartFix({ id, children, primary }: { id: number; children: ReactNode; primary?: boolean }) {
  const s = useContext(SettingsNow), [open, set] = useState(false), [over, setOver] = useState<Over>({ agent: '', model: '', effort: '' })
  const start = () => api('POST', `/findings/${id}/fix`, { set: Object.fromEntries(Object.entries(over).filter(x => x[1])) })
  if (!s) return <Act run={start}>{children}</Act>
  const base = crewFor(s, true)
  return <div className="start-fix"><Act className={primary ? 'primary' : ''} run={start}>{children}</Act><button className="crew-button" aria-expanded={open} title="Choose who does it" onClick={() => set(!open)}><CrewTag of={crew(base, over)} plain /><Icon name="right" size={13} /></button>
    {open && <CrewFields value={over} base={base} inherit="As in Settings" save={setOver} />}</div>
}
