/** Realistic pictures of drawn screens: who makes them, your key, and what to do where one is missing. */
import { useState } from 'react'
import { api, useLive, type Painting, type PictureJob, type State } from './api.ts'
import { SetCard } from './Connection.tsx'
import { Chips } from './Fields.tsx'
import { Icon } from './Icon.tsx'
import { Act, Note } from './ui.tsx'

const change = (patch: object) => api('PATCH', '/settings', { pictures: patch })

export function PicturesCard({ s }: { s: State }) {
  const { data: p, reload } = useLive<Painting>('/pictures'), { pictures } = s.settings, [open, setOpen] = useState(false), [key, setKey] = useState('')
  const say = !p ? undefined : !p.on ? 'Off' : p.by === 'openai' ? 'With your OpenAI key' : p.by === 'codex' ? 'With Codex' : 'Nobody makes them yet'
  return <SetCard icon="visual" title="Realistic pictures" light={!p ? undefined : p.by ? 'done' : 'idle'} say={say} note="Designs in votes and direction reviews are shown as finished products. Without a key, Codex makes the pictures on your ChatGPT plan. If neither is there, you see the page as the agent drew it.">
    <label className="check switch"><input type="checkbox" role="switch" checked={pictures.on} onChange={e => void change({ on: e.target.checked }).then(reload)} /><span>Make realistic pictures<small>The drawn page or a screenshot of your product is sent to OpenAI for this.</small></span></label>
    {p?.key && <Chips label="Detail" hint="High takes longer and costs more." options={[['medium', 'Medium'], ['high', 'High']]} value={pictures.detail} save={detail => change({ detail })} />}
    {p?.key ? <div className="buttons"><span className="muted">Your key is kept in {s.secretsIn}.</span><Act className="small" run={async () => { await api('DELETE', '/pictures'); reload() }}>Remove the key</Act></div>
      : p && <div className="buttons"><button aria-expanded={open} onClick={() => setOpen(!open)}>Use your OpenAI key</button></div>}
    {open && p && !p.key && <>
      <ol className="how"><li><span><b>Create an API key</b><small>OpenAI bills each picture to your account. It may ask you to verify your organisation first.</small></span><a className="button small" href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">Open OpenAI<Icon name="out" size={13} /></a></li><li><span><b>Paste it here</b><small>It is kept in {s.secretsIn}</small></span></li></ol>
      <div className="add-line"><input type="password" aria-label="OpenAI API key" autoComplete="off" value={key} placeholder="sk-…" onChange={e => setKey(e.target.value)} /><Act className="primary" disabled={!key.trim()} run={async () => { await api('POST', '/pictures', { key }); setKey(''); setOpen(false); reload() }}>Save</Act></div></>}
  </SetCard>
}

/** Says why designs are shown as drawn, and offers to make their pictures. */
export function Plain({ missing, why, job, make }: { missing: boolean; why?: string | null; job: PictureJob | null; make: () => Promise<unknown> }) {
  const { data: p } = useLive<Painting>(missing ? '/pictures' : null)
  if (job) return <Note icon="visual">{job.status === 'queued' ? 'The realistic pictures wait for a free place.' : job.lastEvent ?? 'Making realistic pictures'}</Note>
  if (!missing || !p || !p.on) return null
  return <Note icon="visual" action={<span className="buttons">{p.by && <Act className="small primary" run={make}>Make realistic pictures</Act>}{p.by !== 'openai' && <a className="button small" href="#/settings/agents">{p.by ? 'Use your OpenAI key' : 'Open the settings'}</a>}</span>}><b>Shown as the agent drew it.</b> {p.by ? why : p.why}</Note>
}
