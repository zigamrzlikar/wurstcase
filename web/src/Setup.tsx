/** Parts of the set-up that Settings shows too. The first visit itself is in SetupFlow.tsx. */
import { useState, type ReactNode } from 'react'
import { api, type SetupInfo } from './api.ts'
import { Icon } from './Icon.tsx'
import { Act } from './ui.tsx'

export const save = (patch: object) => api('PATCH', '/settings', patch)
type Agent = SetupInfo['agents'][number]
type Part = { info: SetupInfo; reload: () => void }
/** Whether jobs can start with this agent as things are. */
export const works = (a: Agent | undefined, apiBilling: boolean) => !!a && a.state !== 'missing' && a.state !== 'signed-out' && (a.billing !== 'api' || apiBilling)
export const stand = (a: Agent): [dot: string, tone: string, text: string] =>
  a.state === 'missing' ? ['idle', '', 'Not installed'] : a.state === 'signed-out' ? ['failed', 'bad', 'Not signed in'] : a.billing === 'api' ? ['asking', 'warn', 'API key, billed for every job']
    : a.billing === 'subscription' ? ['done', '', a.plan === 'ChatGPT' ? 'ChatGPT plan' : `${(a.plan ?? '').replace(/^./, c => c.toUpperCase())} plan`.trim()] : ['asking', 'warn', 'Did not say which sign-in it uses']

/** Who does the work. The factory only starts what you installed, so signing in happens there and never here. */
export function AgentPicker({ info, reload, plain }: Part & { /** Only how they stand; which one does what is chosen elsewhere. */ plain?: boolean }) {
  const now = info.agents.find(a => a.id === info.agent), choose = async (patch: object) => { await save(patch); reload() }, lost = info.agents.filter(a => a.state === 'missing' || a.state === 'signed-out')
  // Help is shown for the agent you chose, and for all of them when none can work.
  const help = lost.filter(a => a.id === info.agent || lost.length === info.agents.length)
  return <div className="set-plain">
    <ul className="set-picks" role="radiogroup" aria-label="Agent">{info.agents.map(a => { const [dot, tone, text] = stand(a); if (plain) return <li key={a.id} className="opt" style={{ cursor: 'default' }}><span><b>{a.label}</b><small className={tone}>{text}</small></span><i className={`dot ${dot}`} aria-hidden /></li>
      return <li key={a.id}><label className="opt">
      <input type="radio" name="agent" checked={info.agent === a.id} disabled={a.state === 'missing'} onChange={() => void choose({ agent: a.id })} /><span><b>{a.label}</b><small className={tone}>{text}</small></span><i className={`dot ${dot}`} aria-hidden /></label></li> })}</ul>
    {help.map(a => <p key={a.id} className="fix">{a.label}: {a.state === 'missing' ? a.install : a.signIn}</p>)}
    {now?.billing === 'api' && <label className="opt"><input type="checkbox" checked={info.apiBilling} onChange={e => void choose({ apiBilling: e.target.checked })} /><span><b>Allow API billing</b><small>Until then no job starts. To use your plan, remove the API key and sign in with it.</small></span></label>}
    {(help.length > 0 || now?.billing === 'api') && <button className="small again" onClick={reload}><Icon name="again" />Check again</button>}
  </div>
}

/** Your home folder is written as ~, to keep paths short. */
export const short = (p: string) => p.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, '~')

export function Folders({ info, reload }: Part) {
  const [path, setPath] = useState(''), chosen = info.folders.filter(f => f.chosen).map(f => f.path), set = async (folders: string[]) => { await save({ folders }); reload() }
  return <div className="set-plain">
    {info.folders.length > 0 && <ul className="set-picks">{info.folders.map(f => <li key={f.path}><label className="opt" title={f.path}><input type="checkbox" checked={f.chosen} onChange={e => void set(e.target.checked ? [...chosen, f.path] : chosen.filter(x => x !== f.path))} /><span><b>{short(f.path)}</b><small>{f.repos === 1 ? '1 repository' : `${f.repos} repositories`}</small></span></label></li>)}</ul>}
    <form className="add-line" onSubmit={e => e.preventDefault()}><input aria-label="Another folder" placeholder="~/code" value={path} onChange={e => setPath(e.target.value)} /><Act className="small" disabled={!path.trim()} run={async () => { await set([...chosen, path]); setPath('') }}>Add</Act></form>
  </div>
}

/** Programs the factory uses besides the agent. GitHub stands with the connections. */
export function Tools({ info, reload }: Part) {
  const { git, browser } = info.tools
  const row = (name: string, dot: string, text: string, act?: ReactNode) => <li className="opt" style={{ cursor: 'default' }}><span><b>{name}</b><small>{text}</small></span>{act || <i className={`dot ${dot}`} aria-hidden />}</li>
  return <div className="set-plain"><ul className="set-picks">
    {!git && row('Git', 'failed', 'Needed to read your projects')}
    {row('Browser', 'done', browser ? 'Ready for personas' : 'For personas, about 100 MB', !browser && <Act className="small" run={async () => { await api('POST', '/browser'); reload() }}>Download</Act>)}
  </ul></div>
}
