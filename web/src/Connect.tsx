/** The cards that sign in to GitHub and Linear. */
import { useState } from 'react'
import { api, useLive, type Github, type Linear, type State } from './api.ts'
import { Connection } from './Connection.tsx'
import { Icon } from './Icon.tsx'
import { Act, Out } from './ui.tsx'

export function GitHubCard() {
  const { data: g, reload } = useLive<Github>('/github')
  if (!g) return <Connection icon="fix" title="GitHub" note="Looking…" />
  const say = { ready: 'Connected', missing: 'Not installed', 'signed-out': 'Not signed in', waiting: 'Waiting for you' }[g.state]
  return <Connection icon="fix" title="GitHub" light={g.state === 'ready' ? 'done' : g.state === 'waiting' ? 'asking' : 'idle'} say={say} note={g.state === 'ready' ? <>{g.user && <>Signed in as <b>{g.user}</b>. </>}Issues come in from there, and changes go back as draft pull requests.</> : g.state === 'missing' ? 'Optional, for issues and draft pull requests. Install gh, GitHub’s own program, then sign in here.' : 'Optional, for issues and draft pull requests.'}>
    {g.state === 'missing' && <div className="buttons"><Out href="https://cli.github.com">Get gh</Out><button className="small" onClick={reload}>Check again</button></div>}
    {g.state === 'signed-out' && <>{g.error && <p className="error">{g.error}</p>}<div className="buttons"><Act className="primary" run={async () => { await api('POST', '/github/sign-in'); reload() }}>Sign in with GitHub</Act></div></>}
    {g.state === 'waiting' && <><p>Enter this code on GitHub: <code className="connect-code">{g.code}</code></p><div className="buttons"><a className="button primary" href={g.url} target="_blank" rel="noreferrer">Open GitHub<Icon name="out" size={13} /></a><Act run={async () => { await api('DELETE', '/github/sign-in'); reload() }}>Cancel</Act></div></>}
  </Connection>
}

export function LinearCard({ s, data: l, reload }: { s: State; data: Linear | null | undefined; reload: () => void }) {
  const [open, setOpen] = useState<'app' | 'key' | null>(null), [client, setClient] = useState(''), [key, setKey] = useState(''), bad = l?.connected && l.error || s.linearError
  if (!l) return <Connection icon="open" title="Linear" note="Asking Linear…" />
  const signIn = async () => { location.href = (await api<{ url: string }>('POST', '/linear/sign-in', { client })).url }
  if (l.connected) return <Connection icon="open" title="Linear" light={bad ? 'failed' : 'done'} say={bad ? 'Has a problem' : 'Connected'} note={l.error ? undefined : <>{l.signedIn ? 'Signed in' : 'With a key'} to <b>{l.organisation}</b> as {l.user}. Each project has its own team, chosen in its Linear step.</>}>
    {l.error && <p className="error">{l.error}</p>}{s.linearError && s.linearError !== l.error && <p className="error">Last sync failed. {s.linearError}</p>}
    <div className="buttons"><Act className="small" run={async () => { await api('DELETE', '/linear'); reload() }}>Disconnect</Act></div></Connection>
  return <Connection icon="open" title="Linear" light="idle" say="Not connected" note="Optional. Send findings there, and bring issues in as work.">
    <div className="buttons">{l.newApp ? <button className="primary" aria-expanded={open === 'app'} onClick={() => setOpen(open === 'app' ? null : 'app')}>Sign in with Linear</button> : <Act className="primary" run={signIn}>Sign in with Linear</Act>}<button aria-expanded={open === 'key'} onClick={() => setOpen(open === 'key' ? null : 'key')}>Use a key</button></div>
    {open === 'app' && l.newApp && <>
      <ol className="how"><li><span><b>Create the app in Linear, once</b><small>The form is filled in for you</small></span><a className="button small" href={l.newApp} target="_blank" rel="noreferrer">Open the form<Icon name="out" size={13} /></a></li><li><span><b>Paste its client ID here</b><small>Not the client secret, which the factory never needs</small></span></li></ol>
      <div className="add-line"><input aria-label="Client ID" autoComplete="off" placeholder="Client ID" value={client} onChange={e => setClient(e.target.value)} /><Act className="primary" disabled={!client.trim()} run={signIn}>Continue</Act></div></>}
    {open === 'key' && <>
      <ol className="how"><li><span><b>Create a personal API key</b><small>In Linear, under Settings, Security and access</small></span><a className="button small" href="https://linear.app/settings/account/security" target="_blank" rel="noreferrer">Open Linear<Icon name="out" size={13} /></a></li><li><span><b>Paste it here</b><small>It is kept in {s.secretsIn}</small></span></li></ol>
      <div className="add-line"><input type="password" aria-label="API key" autoComplete="off" value={key} placeholder="lin_api_…" onChange={e => setKey(e.target.value)} /><Act className="primary" disabled={!key} run={async () => { await api('POST', '/linear', { key }); setKey(''); reload() }}>Connect</Act></div></>}
  </Connection>
}
