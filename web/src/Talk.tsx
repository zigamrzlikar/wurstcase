import { useState } from 'react'
import { api, type Settings } from './api.ts'
import { Icon } from './Icon.tsx'
import { Chips } from './Fields.tsx'
import { SetCard } from './Connection.tsx'
import { MacNotifications } from './Notify.tsx'
import { Act } from './ui.tsx'

/** Who votes on designs. They all use this page for now. */
export function People({ s }: { s: Settings }) {
  const [name, setName] = useState(''), save = (voters: Settings['voters']) => api('PATCH', '/settings', { voters })
  return <>
    <p className="muted">With more than one person, a round ends when everyone has voted, or when you close it. For now they all vote on this computer.</p>
    <ul className="rows people-list">{s.voters.map(v => <li key={v.id}><input aria-label="Name" defaultValue={v.name} onBlur={e => { const to = e.target.value.trim(); if (to && to !== v.name) void save(s.voters.map(x => x.id === v.id ? { ...x, name: to } : x)) }} />{s.voters.length > 1 && <Act className="icon-button" aria-label={`Remove ${v.name}`} run={() => save(s.voters.filter(x => x.id !== v.id))}><Icon name="close" size={14} /></Act>}</li>)}</ul>
    <form className="add-line" onSubmit={e => e.preventDefault()}><input aria-label="New person" placeholder="Add a person" value={name} onChange={e => setName(e.target.value)} /><Act disabled={!name.trim()} run={async () => { await save([...s.voters, { id: '', name: name.trim() }]); setName('') }}>Add</Act></form>
  </>
}

const TYPE = { slack: ['Slack', 'https://hooks.slack.com/services/…'], discord: ['Discord', 'https://discord.com/api/webhooks/…'], webhook: ['Webhook', 'https://…'] } as const
/** Places messages can go, and what the factory tells you on its own. */
export function Talk({ s, where }: { s: Settings; where: string }) {
  const [adding, setAdding] = useState(false), [type, setType] = useState<keyof typeof TYPE>('slack'), [name, setName] = useState(''), [url, setUrl] = useState(''), [tested, setTested] = useState('')
  const alerts = (patch: Partial<Settings['alerts']>) => api('PATCH', '/settings', { alerts: { ...s.alerts, ...patch } })
  const say = (k: 'asking' | 'failed' | 'vote', label: string) => <label className="check switch"><input type="checkbox" role="switch" checked={s.alerts[k]} onChange={e => alerts({ [k]: e.target.checked })} /><span>{label}</span></label>
  return <>
    <SetCard icon="notify" title="Tell me when">
    {say('asking', 'A workflow waits for my answer')}{say('vote', 'Two designs are ready to compare')}{say('failed', 'A step failed')}
    <Chips label="Send these to" options={[['mac', 'This computer'], ...s.connections.map((c): [string, string] => [c.id, c.name])]} value={s.alerts.to} save={to => alerts({ to })} />
    <MacNotifications />
    </SetCard><SetCard icon="refer" title="Where messages can go" note={`Used here and in “Send a message” steps. Addresses are kept in ${where}.`}>
    {s.connections.length > 0 && <ul className="rows people-list">{s.connections.map(c => <li key={c.id}><span><b>{c.name}</b><small>{tested === c.id ? 'Test message sent' : TYPE[c.type][0]}</small></span><Act className="small" run={async () => { await api('POST', `/connections/${c.id}/test`); setTested(c.id) }}>Send a test</Act><Act className="icon-button" aria-label={`Remove ${c.name}`} run={async () => { if (confirm(`Remove ${c.name}? Steps that use it will fail until you choose another.`)) await api('DELETE', `/connections/${c.id}`) }}><Icon name="close" size={14} /></Act></li>)}</ul>}
    {adding ? <div className="own-form">
      <label className="field inline"><span>Kind</span><select value={type} onChange={e => setType(e.target.value as typeof type)}>{Object.entries(TYPE).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="field">Name<input value={name} onChange={e => setName(e.target.value)} placeholder={`${TYPE[type][0]}, #product`} /></label>
      <label className="field">Address<small>{type === 'webhook' ? 'Gets a POST with title and text as JSON.' : `An incoming webhook, made in ${TYPE[type][0]}. Whoever has it can post there.`}</small><input type="password" autoComplete="off" value={url} onChange={e => setUrl(e.target.value)} placeholder={TYPE[type][1]} /></label>
      <div className="buttons"><Act className="primary" disabled={!url.trim() || !name.trim()} run={async () => { await api('POST', '/connections', { name, type, url }); setUrl(''); setName(''); setAdding(false) }}>Add</Act><button onClick={() => { setAdding(false); setUrl('') }}>Cancel</button></div>
    </div> : <button className="small" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add Slack, Discord or a webhook</button>}
    </SetCard>
  </>
}
