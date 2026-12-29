/** Settings, drawn as the line work goes along: where it comes from, who does it, what waits for you, and who hears about it. */
import { useState, type ReactNode } from 'react'
import { PLANS } from '../../server/plan.ts'
import { ago, api, useLive, type Linear, type SetupInfo, type State } from './api.ts'
import { Crews } from './Crew.tsx'
import { GitHubCard, LinearCard } from './Connect.tsx'
import { SetCard, type Light } from './Connection.tsx'
import { Chips } from './Fields.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { AddSource, Feeds } from './Sources.tsx'
import { AgentPicker, Folders, Tools } from './Setup.tsx'
import { People, Talk } from './Talk.tsx'
import { PicturesCard } from './Pictures.tsx'
import { Act } from './ui.tsx'

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const change = (patch: object) => api('PATCH', '/settings', patch)

/** A folder of notes, such as an Obsidian vault, that gets a copy of what the factory writes. */
function Notes({ s }: { s: State }) {
  const [path, setPath] = useState(s.settings.knowledge), [out, setOut] = useState(s.settings.keepOut.join(', '))
  return <>
    <label className="field">Folder<input value={path} placeholder="Empty: only in the factory" onChange={e => setPath(e.target.value)} /></label>
    <label className="field">Never write there about<small>Names of repositories, or how they begin, with commas between them.</small><input value={out} onChange={e => setOut(e.target.value)} /></label>
    <div className="buttons"><Act disabled={path === s.settings.knowledge && out === s.settings.keepOut.join(', ')} run={() => change({ knowledge: path, keepOut: out.split(',') })}>Save</Act></div>
  </>
}

export function SettingsPage({ s, at }: { s: State; at?: string }) {
  const { data: info, reload } = useLive<SetupInfo>('/setup'), linear = useLive<Linear>('/linear'), { settings } = s
  const folders = info?.folders.filter(f => f.chosen).length ?? 0, connected = Number(info?.tools.github === 'ready') + Number(!!linear.data?.connected) + settings.feeds.length
  const lost = info?.agents.filter(a => a.state !== 'missing' && a.state !== 'signed-out').length === 0, told = Object.values(settings.alerts).filter(v => v === true).length, plans = PLANS.find(x => x[0] === settings.plans)
  const always = ['off', 'never'].includes(settings.plans) ? '' : ' Plans with a question, or that touch sign-in, payments, stored or private data, always wait.'
  const parts: { id: string; icon: IconName; title: string; light: Light; now: string; more: string; body: ReactNode }[] = [
    { id: 'projects', icon: 'index', title: 'Projects', light: folders ? 'done' : 'idle', now: info ? count(folders, 'folder') : '…', more: settings.knowledge ? 'Notes are copied' : 'Notes stay here', body: <>
      <SetCard icon="index" title="Project folders" note="Where the factory looks for projects to enrol.">{info && <Folders info={info} reload={reload} />}</SetCard>
      <SetCard icon="document" title="Notes" note="Documents always stay in the factory. Give a folder, and the overview and launch plan of each project are written there as Markdown too. Pages you wrote are not changed."><Notes s={s} /></SetCard></> },
    { id: 'connections', icon: 'intake', title: 'Connections', light: s.linearError ? 'failed' : connected ? 'done' : 'idle', now: info && linear.data ? `${connected} connected` : '…', more: 'Work comes in', body: <>
      <GitHubCard />
      <LinearCard s={s} data={linear.data} reload={linear.reload} />
      <Feeds s={settings} types={s.feedTypes} />
      <SetCard icon="plus" title="Another tool" note={`Jira, customer feedback or any list of requests. The factory only reads from it, and its token is kept in ${s.secretsIn}.`}><AddSource types={s.feedTypes} /></SetCard></> },
    { id: 'agents', icon: 'ask', title: 'Agents', light: lost ? 'failed' : 'done', now: settings.agent === 'codex' ? 'Codex' : 'Claude Code', more: count(info?.agents.filter(a => a.state !== 'missing').length ?? 0, 'installed', 'installed'), body: info ? <>
      <Crews s={settings} missing={info.agents.filter(a => a.state === 'missing').map(a => a.id)} />
      <SetCard icon="team" title="Installed agents"><AgentPicker plain info={info} reload={reload} /></SetCard>
      <PicturesCard s={s} />
      <SetCard icon="web" title="Other programs"><Tools info={info} reload={reload} />{info.broken.length > 0 && <p className="error">These add-ons could not be loaded: {info.broken.join('; ')}</p>}</SetCard></> : <p className="muted">Looking…</p> },
    { id: 'approvals', icon: 'verify', title: 'Approvals', light: 'done', now: plans?.[1] ?? '', more: count(settings.voters.length, 'voter'), body: <>
      <SetCard icon="plan" title="Before anything is built" note={`${plans?.[2] ?? ''}${always}`}><Chips label="Plans that wait for your yes" options={PLANS.map(([v, l]) => [v, l])} value={settings.plans} save={plans => change({ plans })} /></SetCard>
      <SetCard icon="vote" title="Who votes on designs"><People s={settings} /></SetCard></> },
    { id: 'messages', icon: 'notify', title: 'Messages', light: told ? 'done' : 'idle', now: told ? `${told} of 3 on` : 'Off', more: settings.connections.find(c => c.id === settings.alerts.to)?.name ?? 'This computer', body: <Talk s={settings} where={s.secretsIn} /> },
    { id: 'limits', icon: 'clock', title: 'Limits', light: s.hold ? 'asking' : settings.schedulerOn ? 'done' : 'idle', now: s.hold ? 'On hold' : settings.schedulerOn ? 'Schedule on' : 'Schedule off', more: `${settings.concurrency} at once, ${Math.round(settings.weeklyUsageLimit * 100)}%`, body: <>
      <SetCard icon="clock" title="Automatic jobs" light={s.hold ? 'asking' : undefined} say="On hold">
        <label className="check switch"><input type="checkbox" role="switch" checked={settings.schedulerOn} onChange={e => change({ schedulerOn: e.target.checked })} /><span>Run scheduled jobs<small>They run while the factory is open. Missed ones start when it opens again.</small></span></label>
        <Chips label="Stop scheduling at" hint="Share of your plan's weekly allowance." options={[0.3, 0.5, 0.7, 0.85, 1].map(v => [String(v), `${Math.round(v * 100)}%`])} value={String(settings.weeklyUsageLimit)} save={v => change({ weeklyUsageLimit: Number(v) })} />
        <dl className="cfg-used">{s.usages.map(u => <div key={u.id}><dt>{u.id === 'codex' ? 'Codex' : 'Claude'}, this week</dt><dd><span className="gauge" aria-hidden><i className={(u.sevenDay ?? 0) >= settings.weeklyUsageLimit ? 'over' : ''} style={{ width: `${Math.min(1, u.sevenDay ?? 0) * 100}%` }} /><em style={{ left: `${Math.min(99, settings.weeklyUsageLimit * 100)}%` }} /></span><b>{u.sevenDay === null ? 'Not known yet' : `${Math.round(u.sevenDay * 100)}%`}</b><small>{u.at ? ago(u.at) : ''}</small></dd></div>)}</dl>
      </SetCard>
      <SetCard icon="play" title="Each job">
        <Chips label="Jobs at once" hint="One per project at most." options={[1, 2, 3, 4].map(n => [String(n), String(n)])} value={String(settings.concurrency)} save={v => change({ concurrency: Number(v) })} />
        {(settings.agent === 'claude' || settings.build.agent === 'claude') && <Chips label="Cap per job" hint="In dollars of usage, as Claude Code counts it." options={[1, 3, 5, 10].map(n => [String(n), `$${n}`])} value={String(settings.maxCostPerRun)} save={v => change({ maxCostPerRun: Number(v) })} />}
      </SetCard></> },
  ]
  const part = parts.find(p => p.id === at) ?? parts[0]
  return <main className="cfg">
    <h1 className="sr">Settings</h1>
    <nav className="cfg-line" aria-label="Parts of the settings">{parts.map(p => <a key={p.id} className="cfg-node" href={`#/settings/${p.id}`} aria-current={p === part ? 'page' : undefined}>
      <span className="stop-head"><span className="glyph" aria-hidden><Icon name={p.icon} size={14} /></span><b>{p.title}</b><i className={`dot ${p.light}`} aria-hidden /></span><strong>{p.now}</strong><small>{p.more}</small></a>)}</nav>
    <div className="cfg-parts" key={part.id}>{part.body}</div>
  </main>
}
