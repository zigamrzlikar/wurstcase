import { useState } from 'react'
import { coreOf, isEarly, PHASES, type CoreFeature, type Phase } from '../../server/early.ts'
import { VERDICTS } from '../../server/evidence.ts'
import { BriefTab, Experience, Look } from './Design.tsx'
import { REASONS } from '../../server/guests.ts'
import { answersOf, FACTS, HOLDS, ITEMS, JOBS, lastStep, OWN, removeStep, ruleText, sides, sourcesIn } from '../../server/workflow.ts'
import type { Hold } from '../../server/types.ts'
import { ago, api, go, LABEL, nameOf, OUTCOME, STATUS, tierName, took, usd, useLive, type Detail, type Finding, type Linear, type Listed, type Overview, type Pain, type Persona, type Run, type RunDetail, type RunKind, type Step } from './api.ts'
import { isMarketing, isMarketingHold } from '../../server/marketing.ts'
import { Answers, Reply } from './Answers.tsx'
import { MarketingPanel } from './Marketing.tsx'
import { Made, RESULT } from './MarketingResults.tsx'
import { Face, Logo } from './brand.tsx'
import { OpenById, OpenRun } from './Crew.tsx'
import { PresetList } from './Presets.tsx'
import { StepEditor, type Workbench } from './Editor.tsx'
import { glyph, Icon, iconOf, type IconName } from './Icon.tsx'
import { Visit } from './Journey.tsx'
import { Past, RunData } from './Runs.tsx'
import { Mark, RivalPage, Rivals, Standing } from './Rivals.tsx'
import { useField, type Field } from './rivals.ts'
import { lastRun, noteOf, sourcesOf, toneOf, type Source, visitsOf, withGuests } from './steps.ts'
import { DocView } from './Doc.tsx'
import { Act, Badge, Bars, EFFORT, Empty, Events, Facts, FindingLines, Lead, Note, Points, Quotes, Section, showOf, Tags, topIds } from './ui.tsx'

const FEATURE = ['stub', 'partial', 'working']
const busy = (r?: Run | null) => r?.status === 'running' || r?.status === 'queued'
/** What one job wrote. The same view shows the newest report and an old one. */
const CORE = { missing: 'Missing', partial: 'Partly', working: 'Works' }, tone = (s: string) => s === 'missing' ? 'stub' : s
const REPORT: Partial<Record<RunKind, (o: any, d: Detail) => React.ReactNode>> = {
  intake: (o, d) => { const now = (o.ids as number[]).flatMap(id => d.findings.find(f => f.id === id) ?? []), fresh = new Set(o.added.map((x: any) => x.id)); return <><p className="lead">{o.added.length ? `${o.added.length} new from ${o.from}` : `Nothing new in ${o.from}`}{o.known ? `, ${o.known} known already` : ''}.</p><FindingLines findings={now.filter(f => fresh.has(f.id))} max={20} /></> },
  index: o => o.repos.map((r: any) => <Section key={r.name} title={r.name}>
    <dl className="stats"><div><dt>Files</dt><dd>{r.files}</dd></div><div><dt>Test files</dt><dd>{r.tests}</dd></div><div><dt>Commits, 30 days</dt><dd>{r.commits30d}</dd></div><div><dt>Uncommitted</dt><dd>{r.uncommitted}</dd></div></dl>
    <Facts rows={[['Languages', <Tags items={r.languages.map((l: any) => l.name).slice(0, 3)} />], ['Built with', r.stack.length > 0 && <Tags items={r.stack.slice(0, 14)} />], ['Branch', r.branch ? <><code>{r.branch}</code> at <code>{r.head || 'no commit'}</code></> : 'No branch'], ['Checks', r.ci ? 'Run on every push' : 'No automatic checks'], ['Scripts', Object.keys(r.scripts).length > 0 && <Tags items={Object.keys(r.scripts)} />], ['Settings', r.envNames.length > 0 && <Tags items={r.envNames} />]]} />
    {r.recent.length > 0 && <><h4>Latest commits</h4><ol className="commits">{r.recent.slice(0, 6).map((x: string, i: number) => { const [, day, text] = /^(\d{4}-\d\d-\d\d)\s+(.+)$/.exec(x) ?? [null, '', x]; return <li key={i}><span>{text}</span>{day && <time>{new Date(day).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</time>}</li> })}</ol></>}
  </Section>),
  core: (o, d) => <>
    <Lead>{o.summary}</Lead>
    <Section title="The smallest complete version"><ul className="rows">{o.complete.map((x: any, i: number) => <li key={i}><span className="numbered"><i className="count">{i + 1}</i>{x.step}</span><span className={`state ${tone(x.state)}`}>{CORE[x.state as CoreFeature['state']]}</span></li>)}</ul></Section>
    <Section title="What to build, in this order">{o.features.length ? <ol className="tasks ordered">{o.features.map((f: any, i: number) => { const at = d.findings.find(x => f.id ? x.id === f.id : x.title === f.title); return <li key={f.title}><header><i className="count">{i + 1}</i><h4>{f.title}</h4>{at && <a className="button small" href={`#/findings/${d.id}/${at.id}`}>Open<Icon name="right" size={13} /></a>}</header>
      <p className="tags"><span className="tag">{f.first ? 'Needed for the first complete version' : 'After the first version'}</span><span className="tag">{f.state === 'partial' ? 'Partly built' : 'Missing'}</span><span className="tag">{EFFORT[f.effort as 'S']}</span></p>
      <p>{f.lets} {f.why}</p><Facts rows={[['Start with', f.smallest], ['Based on', `${BASIS[f.basis]}. ${f.evidence}`]]} />
      <h5>Works when</h5><Points tone="good" items={f.done} /></li> })}</ol> : <p>Nothing is missing from the core.</p>}</Section>
    {o.wait.length > 0 && <Section title="Good ideas that can wait"><Points items={o.wait.map((x: any) => ({ title: x.what, text: x.why }))} /></Section>}
    {d.counts.later > 0 && <Note icon="clock" action={<a className="button small" href={`#/findings/${d.id}`}>Open Findings</a>}>{d.counts.later} finding{d.counts.later === 1 ? '' : 's'} set aside. They are under “Set aside”.</Note>}
  </>,
  analyse: (o, d) => <>
    <p className="lead">{o.oneLiner}</p>
    {o.core && <><Section title="The idea"><div className="idea"><p>{o.idea.promise}</p><Note icon="ask" action={<a className="button small" href={`#/p/${d.id}/project/settings`}><Icon name="edit" size={13} />Put it in your words</a>}>{o.idea.basis}</Note></div></Section>
      <Section title={`${coreOf(o)!.done} of ${coreOf(o)!.of} core features work`}><ul className="rows">{(o.core as CoreFeature[]).map(f => <li key={f.name}><span>{f.name}</span><span className={`state ${tone(f.state)}`}>{CORE[f.state]}</span></li>)}</ul></Section>
      <Section title={isEarly(o, d.config.phase) ? 'Still at an early stage' : `Stage: ${o.stage}`}><p>{o.stageWhy}</p></Section></>}
    <Section title={`${o.readiness.score}% ready to launch`}><span className="meter" aria-hidden><i className="yes" style={{ flexGrow: o.readiness.score }} /><i className="rest" style={{ flexGrow: 100 - o.readiness.score }} /></span><p>{o.readiness.reason}</p>{o.readiness.blockers.length > 0 && <><h4>In the way</h4><Points tone="bad" items={o.readiness.blockers} /></>}</Section>
    <Section title={`${o.features.filter((f: any) => f.state === 'working').length} of ${o.features.length} features work`}><ul className="rows">{[...o.features].sort((a: any, b: any) => FEATURE.indexOf(a.state) - FEATURE.indexOf(b.state)).map((f: any) => <li key={f.name}><span>{f.name}</span><span className={`state ${f.state}`}>{{ stub: 'Not real yet', partial: 'Partly', working: 'Works' }[f.state as string] ?? f.state}</span></li>)}</ul></Section>
    <Section title="How it is built"><DocView>{o.architecture}</DocView></Section>
    <div className="halves"><Section title="Strengths"><Points tone="good" items={o.strengths} /></Section>
      <Section title="Risks"><Points tone="warn" items={o.risks.map((r: any) => ({ title: r.title, text: r.why }))} /></Section></div>
    <Section title="Who it is for"><Points tone="people" items={o.audience} /></Section>
  </>,
  document: o => <><Note icon="document">{o.savedTo ? <>Saved in your knowledge base<small>{o.savedTo.split('/projects/').pop()}</small></> : <>Kept in the factory only<small>This project has no bundle here</small></>}</Note><DocView>{o.markdown}</DocView></>,
  plan: (o, d) => <>{o.savedTo && <Note icon="document" action={<a className="button small" href={`#/findings/${d.id}`}>Tasks in Findings</a>}>Saved in your knowledge base<small>{o.savedTo.split('/projects/').pop()}</small></Note>}<DocView to={t => { const f = d.findings.find(x => x.title === t); return f && `#/findings/${d.id}/${f.id}` }}>{o.markdown}</DocView></>,
  complaints: (o, d) => <>
    <Lead>{o.summary}</Lead>
    <dl className="stats three"><div><dt>Reviews and pages read</dt><dd>{o.items}</dd></div><div><dt>Problems found</dt><dd>{d.complaints.length}</dd></div><div title="Every quote is compared with its source"><dt>Quotes that did not match</dt><dd>{o.refused}</dd></div></dl>
    {d.complaints.map(p => <article key={p.id} className="problem"><header><h4>{p.title}</h4><span className="tag"><Icon name="persona" size={13} />{p.people} people</span></header><p>{p.situation}</p>
      <Facts rows={[['Who', p.who], ['They now', p.workaround]]} /><h5>In {d.name}</h5>{found(d, p)}<h5>What they wrote</h5><Quotes pain={p} max={2} /></article>)}
  </>,
  verify: (o, d) => <>
    <Note icon="verify">Someone who did not report it repeats each finding, in the product and in its code.</Note>
    <Bars rows={Object.entries(VERDICTS).map(([k, l]) => [l, d.findings.filter(f => f.proof?.verdict === k).length, k === 'confirmed' ? 'yes' : k === 'not_there' ? 'no' : ''])} />
    {o.checked.length > 0 && <Section title="Last batch"><ul className="rows">{o.checked.map((x: any) => <li key={x.id}><span>{x.title}</span><span className={`state ${x.verdict === 'confirmed' ? 'working' : x.verdict === 'not_there' ? 'stub' : ''}`}>{VERDICTS[x.verdict as keyof typeof VERDICTS]}</span></li>)}</ul></Section>}
  </>,
  ask: (o, d) => <><Lead>{o.headline}</Lead><DocView>{o.report}</DocView></>,
  pick: (o, d) => <><p className="lead">{o.ids.length ? `Picked ${o.ids.length} of ${o.fit} that fit` : 'Nothing to pick'}</p><p>{o.why}.</p><FindingLines findings={d.findings.filter(f => o.ids.includes(f.id))} /></>,
  notify: o => <><p className="muted">Sent to {o.to}</p><p className="message">{o.text}</p></>,
  decide: o => <div className="verdict achieved"><b>{o.answer}</b><span>{o.reason}</span></div>,
}
const COMPLAINT: Record<string, string> = { 'handled well': 'working', 'same problem': 'stub' }
const BASIS: Record<string, string> = { stated: 'The idea says so', offered: 'The product already offers it', started: 'Begun in the code', expected: 'People expect it from a product like this' }
function Report({ d, run, tab, how }: { d: Detail; run: Run; tab?: string; how?: string }) {
  if (!run.output) return <Empty>This job left no report.</Empty>
  if (run.kind === 'persona') return <Visit d={d} run={run} />
  if (run.kind === 'competitors') return tab === 'rivals' ? <Rivals o={run.output} d={d} how={how} /> : <Standing o={run.output} d={d} />
  if (run.kind === 'visual' || run.kind === 'ux') return tab === 'brief' ? <BriefTab b={run.output.brief} /> : run.kind === 'visual' ? <Look d={d} run={run} /> : <Experience d={d} run={run} />
  if (isMarketing(run.kind)) return <div className="mk">{RESULT[run.kind]?.(run.output) ?? <Made o={run.output} />}</div>
  const mine = run.kind === 'ask' || run.kind === 'analyse' ? d.findings.filter(f => f.runId === run.id) : []
  return <>{REPORT[run.kind]?.(run.output, d)}{mine.length > 0 && <Section title={`Found ${mine.length} thing${mine.length === 1 ? '' : 's'}`}><FindingLines findings={mine} /></Section>}</>
}
/** What the visits showed about one complaint. */
const found = (d: Detail, p: Pain) => {
  const seen = d.personaOutputs.flatMap(r => (r.output?.complaints ?? []).filter((c: any) => c.id === p.id).map((c: any) => ({ ...c, name: r.output.persona.name, who: d.config.personas.find(x => x.id === r.params.personaId) })))
  return seen.length ? <ul className="tested">{seen.map((s: any) => <li key={s.name}>{s.who && <Face persona={s.who} />}<div><header><b>{s.name}</b><span className={`state ${COMPLAINT[s.result] ?? ''}`}>{s.result[0].toUpperCase() + s.result.slice(1)}</span></header><small>{s.saw}</small></div></li>)}</ul> : <p className="muted">No visit has tested this yet.</p>
}

/** Whether the building steps take from a source. */
const UseSource = ({ d, x, bench }: { d: Overview; x: Source; bench: Workbench }) => <label className="check switch use-source"><input type="checkbox" checked={x.used} onChange={e => void bench.take(x.key, e.target.checked)} /><span>Build from {x.key === 'discover' ? 'what the factory finds' : x.name}<small>{x.used ? `${x.all} open${x.asked ? `, ${x.asked} need your yes` : ''}` : 'Left out. You can still build one by hand'}</small></span></label>
const HOLD_ORDER = (Object.keys(HOLDS) as Hold[]).filter(h => !isMarketingHold(h))
/** Where every source meets: what is ready, where it comes from, what has to happen first, and what is done with it. */
function BacklogPanel({ d, bench }: { d: Detail; bench: Workbench }) {
  const { behind } = sides(d.workflow), steps = d.workflow.steps.filter(s => behind.has(s.id)), waits = steps.filter(s => s.type === 'wait'), b = d.backlog
  return <>
    {bench.error && <p className="error" role="alert">{bench.error}</p>}
    <dl className="stats"><div><dt>Ready to build</dt><dd>{b.ready}</dd></div><div><dt>Need your yes</dt><dd>{b.asked + b.plan}</dd></div><div><dt>Being built</dt><dd>{b.going}</dd></div><div><dt>To review</dt><dd>{b.review}</dd></div></dl>
    <div className="buttons"><a className="button primary" href={`#/build/${d.id}`}>Open Build</a><a className="button" href={`#/backlog/${d.id}`}>See the backlog</a></div>
    <Section title="Where it comes from"><div className="source-list">{sourcesOf(d, bench.feeds).map(x => <UseSource key={x.view} d={d} x={x} bench={bench} />)}</div><button className="small" onClick={bench.addSource}><Icon name="plus" size={14} />Add a source</button></Section>
    {steps.length > 0 && <Section title="Before anything is built">{waits.length > 0 && <Steps d={d} steps={waits} />}<div className="hold-list">{HOLD_ORDER.filter(h => !waits.some(s => s.hold === h)).map(h => <button key={h} onClick={() => bench.hold(h)}><span className="glyph"><Icon name={iconOf({ type: 'wait', hold: h })} size={14} /></span><span><b>{HOLDS[h].title}</b><small>{HOLDS[h].hint}</small></span><Icon name="plus" size={14} /></button>)}</div></Section>}
    <Section title="What happens next">{steps.length ? <><p className="muted">These start when everything before the backlog is done.</p><Steps d={d} steps={steps} /><button className="small" onClick={() => bench.presets('build')}><Icon name="arrange" size={14} />Presets for Build</button></> : <><PresetList p={d} half="build" use={bench.use} /><Note icon="verify">Nothing is merged, and every step can be changed or left out.</Note></>}</Section>
  </>
}
/** A step that waits: what for, and your answer. For an approval you choose what goes on. */
function Waiting({ d, s }: { d: Detail; s: Step }) {
  const now = d.flow?.state[s.id], tone = toneOf(d, s), offer = (now?.offer ?? []).map(id => d.findings.find(f => f.id === id || f.also.some(x => x.id === id))).filter(f => !!f), [off, setOff] = useState<number[]>([])
  const only = now?.offer?.filter(id => !off.includes(id)), idOf = (f: Finding) => now!.offer!.find(id => f.id === id || f.also.some(x => x.id === id))!
  const next = d.workflow.links.filter(l => l.from === s.id).map(l => d.workflow.steps.find(x => x.id === l.to)).filter(x => !!x)
  return <>
    <p className="lead">{HOLDS[s.hold!].hint}.</p>
    {tone === 'asking' && <>{offer.length > 0 && <fieldset className="who offer"><legend>Build these?</legend>{offer.map(f => { const id = idOf(f); return <label key={id} className="check"><input type="checkbox" checked={!off.includes(id)} onChange={e => setOff(e.target.checked ? off.filter(x => x !== id) : [...off, id])} /><span>{f.title}<small>{[LABELS[f.severity], EFFORT[f.effort].toLowerCase(), f.origin ? `from ${f.origin.name}` : 'found by the factory'].join(', ')}</small></span><a className="icon-button" aria-label={`Open ${f.title}`} href={`#/findings/${d.id}/${f.id}`}><Icon name="right" size={14} /></a></label> })}</fieldset>}
      <div className="asking-box"><b>{offer.length ? `${only!.length} of ${offer.length} go on` : 'Go on?'}</b><Answers p={d} s={s} only={now?.offer && only} /></div></>}
    {tone === 'paused' && <div className="asking-box calm"><b>{noteOf(d, s)}</b><Answers p={d} s={s} /></div>}
    {tone !== 'asking' && tone !== 'paused' && <>{now?.why && <p>{now.why}.</p>}{!!now?.let?.length && <Section title="Went on"><FindingLines findings={offer.filter(f => now.let!.includes(idOf(f)) || now.let!.includes(f.id))} /></Section>}{!now?.why && <Empty>The workflow has not come here yet.</Empty>}</>}
    {next.length > 0 && <Section title="Then"><Steps d={d} steps={next} /></Section>}
  </>
}
const LABELS = { high: 'Important', medium: 'Worth doing', low: 'Small' }
/** One agent's work on one finding: what it does, and where to go on with it. */
function Job({ d, id }: { d: Detail; id: number }) {
  const { data: r, error } = useLive<RunDetail>(`/runs/${id}`), f = d.findings.find(x => x.id === r?.params.findingId)
  if (!r) return error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>
  return <>
    <OpenRun r={r} />
    {f && <Section title="What it works on"><FindingLines findings={[f]} /></Section>}
    {r.error && <p className="error">{r.error}</p>}
    <Section title={busy(r as never) ? 'What it is doing' : 'What it did'}><Events key={r.id} id={r.id} /></Section>
    {busy(r as never) && <Act className="small" run={() => api('POST', `/runs/${r.id}/cancel`)}>Cancel this job</Act>}
  </>
}
/** What a step did to each finding this time. */
function Worked({ d, s }: { d: Detail; s: Step }) {
  const mine = d.runs.filter(r => r.params.step === s.id && (!d.flow || r.params.flow === d.flow.id)), votes = d.votes.filter(v => v.step === s.id)
  const rows = s.kind === 'vote' ? mine.filter((r, i) => mine.findIndex(x => x.params.ballot === r.params.ballot) === i) : mine
  if (!rows.length) return <Empty>{d.flow?.state[s.id]?.status === 'done' ? 'There was nothing for this step to do this time.' : JOBS[s.kind!]?.hint}</Empty>
  return <ul className="past">{rows.map(r => { const v = votes.find(x => x.id === r.params.ballot), says = s.kind === 'vote' ? v ? v.status === 'making' ? 'Designs are being drawn' : v.status === 'stuck' ? 'Stuck, needs you' : 'Waits for your choice' : 'Decided' : r.gist ?? STATUS[r.status]
    return <li key={r.id}><a href={s.kind === 'vote' ? `#/vote/${r.params.ballot}` : `#/p/${d.id}/job-${r.id}`}><i className={`dot ${v && v.status !== 'making' ? 'queued' : r.status}`} /><span><b>{r.about ?? nameOf(r, d)}</b><small>{[says, ago(r.finishedAt ?? r.createdAt)].join(', ')}</small>{r.error && <small className="error">{r.error}</small>}</span><Icon name="right" size={14} /></a></li> })}</ul>
}

function LinearPanel({ d, bench }: { d: Detail; bench: Workbench }) {
  const { data } = useLive<Linear>('/linear')
  const save = (config: object) => api('PATCH', `/projects/${d.id}`, { config })
  if (!data) return <p className="muted">Asking Linear…</p>
  if (!data.connected) return <><Note icon="open" action={<a className="button small primary" href="#/settings/connections">Connect Linear</a>}><b>Linear is not connected yet</b><small>Findings stay in the factory until it is</small></Note></>
  const mine = sourcesOf(d, bench.feeds).find(x => x.key === 'linear')!, team = data.teams.find(t => t.id === d.config.linearTeamId)
  const linked = d.findings.filter(f => f.linearIdentifier)
  return <>
    {data.error && <p className="error">{data.error}</p>}
    <p className="muted">Issues go to {data.organisation}. Everyone in the team you choose can see them.</p>
    <label className="field">Team<select value={d.config.linearTeamId} onChange={e => save({ linearTeamId: e.target.value, linearProjectId: '' })}><option value="">Choose a team</option>{data.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    {team && <label className="field">Linear project<select value={d.config.linearProjectId} onChange={e => save({ linearProjectId: e.target.value })}><option value="">No project</option>{team.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {team && !d.config.linearProjectId && <Act run={async () => { const p = await api<{ id: string }>('POST', '/linear/projects', { name: d.name, teamId: team.id }); await save({ linearProjectId: p.id }) }}>Create “{d.name}” in Linear</Act>}
    {team && <label className="check"><input type="checkbox" checked={d.config.autoPush} onChange={e => save({ autoPush: e.target.checked })} /><span>Send every new finding to Linear without asking me</span></label>}
    {team && <Section title="As a source"><div className="source-list"><label className="check switch"><input type="checkbox" checked={!!mine.step} onChange={e => e.target.checked ? bench.read('linear') : bench.save(removeStep(d.workflow, mine.step!.id))} /><span>Bring in issues that others wrote<small>Asked each time the workflow runs. They wait in the backlog for your yes</small></span></label><UseSource d={d} x={mine} bench={bench} /></div></Section>}
    <Section title="Issues">{linked.length ? <ul className="lines">{linked.map(f => <li key={f.id}><a href={f.linearUrl ?? '#'} target="_blank" rel="noreferrer"><span className="tag">{f.linearIdentifier}</span><span><b>{f.title}</b><small>{f.linearState}</small></span><Icon name="out" size={14} /></a></li>)}</ul> : <p className="muted">Send a finding to Linear and it is listed here with its state.</p>}</Section>
  </>
}

/** The job that is going on, or the reason the last one ended badly. */
function Now({ run }: { run: Run | null | undefined }) {
  if (!run || run.status === 'done') return null
  return <section className={`now ${run.status}`}><div className="now-head"><Badge status={run.status} /><span className="muted">{run.status === 'running' ? took(run) : ''}</span>{busy(run) && <Act className="small" run={() => api('POST', `/runs/${run.id}/cancel`)}>Cancel</Act>}</div>
    {run.error && run.status === 'failed' && <p className="error">{run.error}</p>}{run.status !== 'queued' && <Events key={run.id} id={run.id} />}</section>
}

function History({ d, runs, base, open, one }: { d: Detail; runs: Listed[]; base: string; open?: number; one?: boolean }) {
  const { data } = useLive<RunDetail>(open ? `/runs/${open}` : null), [steps, showSteps] = useState(false)
  if (open) return !data ? <p className="muted">Loading…</p> : <>
    <p className="back-line"><a className="button small" href={`#${base}/history`}><Icon name="left" size={14} />All runs</a><span className="muted">{new Date(data.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
    <div className="tabs" role="group" aria-label="View"><button aria-pressed={!steps} onClick={() => showSteps(false)}>Report</button><button aria-pressed={steps} onClick={() => showSteps(true)}>What it did</button></div>
    <OpenRun r={data} />{steps ? <Events id={open} /> : data.status === 'done' ? <Report d={d} run={data} /> : <p className={data.error ? 'error' : 'muted'}>{data.error ?? 'It did not finish, so there is no report.'}</p>}</>
  if (!runs.length) return <Empty>It has not run yet.</Empty>
  return <ul className="past">{runs.map(r => <li key={r.id}><a href={`#${base}/history/${r.id}`}><i className={`dot ${r.status}`} title={STATUS[r.status]} /><span><b>{r.kind === 'persona' && !one ? `${nameOf(r, d)}${r.gist ? `, ${(OUTCOME[r.gist] ?? r.gist).toLowerCase()}` : ''}` : r.gist ? OUTCOME[r.gist] ?? r.gist : STATUS[r.status]}</b><small className="figures"><span>#{r.id}</span><span>{ago(r.finishedAt ?? r.createdAt)}</span><span>{took(r) || '–'}</span><span>{r.cost > 0 ? usd(r.cost) : '–'}</span>{r.trigger === 'schedule' && <span>scheduled</span>}</small>{r.error && <small className="error">{r.error}</small>}</span>{r.found > 0 && <em>{r.found} found</em>}<Icon name="right" size={14} /></a></li>)}</ul>
}

/** Where a decision stands: its question, what settled it, and where each answer leads. */
function Decision({ p, s }: { p: Overview; s: Step }) {
  const now = p.flow?.state[s.id], asking = toneOf(p, s) === 'asking', name = (id: string) => p.workflow.steps.find(x => x.id === id)?.title ?? id
  return <>
    <p className="lead">{s.by === 'rule' && s.rule ? `Yes when: ${ruleText(s.rule)}` : s.by === 'type' ? 'Each finding goes the way of its type, several ways at once if there are several types.' : s.by === 'me' ? 'The workflow waits here for you.' : 'The agent decides from the reports so far.'}</p>
    {asking && <div className="asking-box"><b>{s.title}</b><Answers p={p} s={s} /></div>}
    {now?.why && (now.answer || now.sorted) && <p>{now.why}.{now.loops ? ` Went back ${now.loops === 1 ? 'once' : `${now.loops} times`}.` : ''}</p>}
    <ul className="branches">{answersOf(s).map(a => { const to = p.workflow.links.filter(l => l.from === s.id && l.answer === a); return <li key={a} className={now?.answer === a || now?.sorted?.[a]?.length ? 'taken' : ''}><b>{a}</b><span>{to.length ? to.map(l => <a key={l.to} className="button small" href={`#/p/${p.id}/${l.to}`}>{l.back ? <><Icon name="again" size={13} />Back to {name(l.to)}</> : name(l.to)}</a>) : <span className="muted">Straight to the findings</span>}</span>{now?.answer === a && <em>Last answer</em>}{!!now?.sorted?.[a]?.length && <em>{now.sorted[a].length} {now.sorted[a].length === 1 ? 'finding' : 'findings'}</em>}</li> })}</ul>
  </>
}
function People({ d, s }: { d: Detail; s?: Step }) {
  const all = s ? visitsOf(d, s) : withGuests(d, d.config.personas)
  if (!all.length) return <Empty>The analysis creates the personas for this project.</Empty>
  const n = (o: string) => all.filter(v => v.visit?.outcome === o).length, went = all.filter(v => v.visit?.outcome).length
  const rest = s ? withGuests(d, d.config.personas.filter(x => !all.some(v => v.who.id === x.id))) : []
  return <>{went > 0 && <><p className="lead">{n('achieved')} of {went} got what they came for.</p><span className="meter" aria-hidden>{ENDS.map(o => n(o) > 0 && <i key={o} className={END[o][1]} style={{ flexGrow: n(o) }} />)}</span></>}
    <Visitors d={d} all={all} />
    {rest.length > 0 && <Section title="Not in this step"><Visitors d={d} all={rest} /></Section>}</>
}
const END: Record<string, [icon: IconName, tone: string]> = { achieved: ['check', 'yes'], partly: ['half', 'partly'], 'gave up': ['close', 'no'], 'could not test': ['zoomout', 'rest'] }, ENDS = Object.keys(END)
function Visitors({ d, all }: { d: Detail; all: ReturnType<typeof visitsOf> }) {
  return <ul className="visitors">{all.map(({ who, visit, guest }) => {
    const r = d.personaOutputs.find(x => x.params.personaId === who.id), found = r ? d.findings.filter(f => f.runId === r.id).length : 0, plan = tierName(d, d.signsInAs[who.id]), now = visit?.run && visit.run.status !== 'done' ? visit.run.status : null
    return <li key={who.id} className={guest ? 'guest' : ''}><a href={`#/p/${d.id}/persona-${who.id}`}>
      <Face persona={who} state={visit?.run?.status} /><b>{who.name}</b>
      <span className="plan">{plan && <em className="tier" title={`Signs in as ${plan}`}>{plan.replace(/ *\(.*/, '')}</em>}{guest && <em className="tier came"><Icon name={guest.reason} size={12} />{REASONS[guest.reason].by} {guest.host.split(' ')[0]}</em>}</span>
      {now ? <em className={`end ${now}`}><i className={`dot ${now}`} aria-hidden />{STATUS[now]}</em> : visit?.outcome ? <em className={`end ${END[visit.outcome]?.[1] ?? 'rest'}`}>{END[visit.outcome] && <Icon name={END[visit.outcome][0]} size={13} />}{OUTCOME[visit.outcome] ?? visit.outcome}</em> : <em className="end rest">{guest ? 'Did not come' : 'Not sent yet'}</em>}
      <span className="visitor-text"><small>{who.role}</small><q>{visit?.story ?? who.goal}</q><small>{[found ? `${found} found` : '', who.device === 'mobile' ? 'Phone' : 'Computer'].filter(Boolean).join(' · ')}</small></span></a></li>
  })}</ul>
}

function Person({ d, persona, own }: { d: Detail; persona: Persona; /** One of the project's personas, and not somebody they brought in. */ own: boolean }) {
  const heard = d.complaints.filter(p => persona.pains?.includes(p.id)), o = d.personaOutputs.find(r => r.params.personaId === persona.id)?.output
  return <>
    <Facts rows={[['Came to', persona.goal], ['About', persona.context], ['Uses', <Tags items={[persona.device === 'mobile' ? 'Phone' : 'Computer', `${persona.patience[0].toUpperCase()}${persona.patience.slice(1)} patience`]} />], ['Signed in', o?.account]]} />
    {heard.length > 0 && <Section title="Stands for real people who wrote">{heard.map(p => <article key={p.id} className="problem"><header><h4>{p.title}</h4></header><Quotes pain={p} max={2} /></article>)}</Section>}
    {own && <div className="buttons"><a className="button" href={`#/p/${d.id}/project/personas`}><Icon name="edit" size={14} />Change who they are</a></div>}
  </>
}

const days = (v: number, all = [0, 1, 7, 14, 30, 90]) => [...new Set([...all, v])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n === 0 ? 'Off' : n === 1 ? 'Every day' : `Every ${n} days`}</option>)
const Steps = ({ d, steps }: { d: Detail; steps: Step[] }) => <ol className="steplist">{steps.map(s => <li key={s.id}><a href={`#/p/${d.id}/${s.id}`}><span className={`glyph ${toneOf(d, s)}`}><Icon name={iconOf(s)} /></span><span><b>{s.title}</b><small>{[noteOf(d, s), s.times ? `${s.times}× in a row` : '', s.skipDays ? `skipped within ${s.skipDays} days` : ''].filter(Boolean).join(', ')}</small></span><Icon name="right" size={14} /></a></li>)}</ol>
function WorkflowTab({ d, bench }: { d: Detail; bench: Workbench }) {
  const c = d.config, set = (k: keyof typeof c.schedule) => (e: { target: { value: string } }) => api('PATCH', `/projects/${d.id}`, { config: { schedule: { ...c.schedule, [k]: Number(e.target.value) } } })
  const row = (k: keyof typeof c.schedule, label: string, hint: string) => <label className="field inline"><span>{label}<small>{hint}</small></span><select value={c.schedule[k]} onChange={set(k)}>{days(c.schedule[k])}</select></label>
  return <>
    {bench.error && <p className="error" role="alert">{bench.error}</p>}
    {d.why ? <><p className="lead">Suggested for {d.name}</p><Points items={d.why} /></> : <p className="lead">Your own workflow</p>}
    <Steps d={d} steps={d.workflow.steps} />
    <div className="buttons"><button onClick={() => bench.presets()}><Icon name="arrange" />Presets</button><button onClick={() => bench.pick({ after: lastStep(d.workflow), inLine: false })}><Icon name="plus" />Add a step</button>
      {!d.why && <Act run={() => bench.suggest()}>Use the suggestion</Act>}</div>
    <Section title="Runs by itself">
      {row('refresh', 'The whole workflow', 'Only when there are new commits')}{row('persona', 'Personas', 'All of them, one after another')}{row('competitors', 'Competitors', 'Web research')}{c.evidence && row('complaints', 'Real complaints', 'New reviews and discussions')}
      <Act run={() => api('PATCH', `/projects/${d.id}`, { paused: !d.paused })}>{d.paused ? 'Resume the schedule' : 'Pause the schedule'}</Act>
    </Section>
  </>
}

/** Changes that need care are saved together. */
function useDraft(d: Detail) {
  const [c, set] = useState(d.config), [saved, setSaved] = useState(false), [touched, setTouched] = useState<Partial<typeof c>>({})
  const edit = (patch: Partial<typeof c>) => { set({ ...c, ...patch }); setTouched({ ...touched, ...patch }); setSaved(false) }
  const dirty = Object.keys(touched).length > 0
  return { c, edit, foot: (dirty || saved) && <div className="buttons sticky">{dirty && <Act className="primary" run={async () => { await api('PATCH', `/projects/${d.id}`, { config: touched }); setTouched({}); setSaved(true) }}>Save changes</Act>}{saved && !dirty && <span className="muted" role="status">Saved</span>}</div> }
}
function PersonasTab({ d }: { d: Detail }) {
  const { c, edit, foot } = useDraft(d), person = (i: number, patch: Partial<Persona>) => edit({ personas: c.personas.map((p, j) => j === i ? { ...p, ...patch } : p) })
  return <>
    {c.personas.map((p, i) => <details key={p.id} className="person"><summary><Face persona={p} /><span><b>{p.name}</b><small>{p.role}</small></span><Icon name="right" size={14} /></summary>
      <label className="field">Name<input value={p.name} onChange={e => person(i, { name: e.target.value })} /></label>
      <label className="field">Role<input value={p.role} onChange={e => person(i, { role: e.target.value })} /></label>
      <label className="field">Came to<textarea value={p.goal} onChange={e => person(i, { goal: e.target.value })} /></label>
      <label className="field">About<textarea value={p.context} onChange={e => person(i, { context: e.target.value })} /></label>
      <label className="field inline"><span>Device</span><select value={p.device} onChange={e => person(i, { device: e.target.value as Persona['device'] })}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label>
      <label className="field inline"><span>Patience</span><select value={p.patience} onChange={e => person(i, { patience: e.target.value as Persona['patience'] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      {d.tiers.length > 0 && <label className="field inline"><span>Signs in as</span><select value={p.tier ?? d.signsInAs[p.id] ?? d.tiers[0].id} onChange={e => person(i, { tier: e.target.value })}>{d.tiers.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>}
      <button className="small danger" onClick={() => edit({ personas: c.personas.filter((_, j) => j !== i) })}>Remove {p.name}</button>
    </details>)}
    {c.personas.length ? <button className="small" onClick={() => edit({ personas: [...c.personas, { id: `person-${Date.now()}`, name: 'New person', role: 'Role', goal: '', context: '', device: 'desktop', patience: 'medium' }] })}><Icon name="plus" size={14} />Add a persona</button> : <p className="muted">The analysis creates these.</p>}
    {foot}
  </>
}
function SettingsTab({ d }: { d: Detail }) {
  const { c, edit, foot } = useDraft(d)
  return <>
    <Section title="How it judges"><label className="check"><input type="checkbox" checked={c.evidence} onChange={e => edit({ evidence: e.target.checked })} /><span>Work from evidence<small>Personas stand for people who really complained, and every finding is repeated before it is listed.</small></span></label></Section>
    <Section title="Idea and stage">
      <label className="field">The idea<textarea value={c.idea} placeholder={d.outputs.analyse?.output?.idea?.promise ?? 'What should it do for people once it is finished?'} onChange={e => edit({ idea: e.target.value })} /></label>
      <label className="field inline"><span>Stage<small>An early product gets its missing core features first, and polish later</small></span><select value={c.phase} onChange={e => edit({ phase: e.target.value as Phase })}>{PHASES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <p className="muted">The next analysis uses what you write here.</p>
    </Section>
    <Section title="Code">
      <Facts rows={d.repos.map(r => [r.name, <code>{r.path}</code>])} />
      <label className="field inline"><span>Read from<small>{c.source === 'remote' ? 'The newest main branch, copied into the factory' : 'Uncommitted work included'}</small></span><select value={c.source} onChange={e => edit({ source: e.target.value as typeof c.source })}><option value="folder">My folder</option><option value="remote">GitHub</option></select></label>
    </Section>
    <Section title="Where personas open it">
      {d.tiers.length > 0 ? <p className="muted">Personas sign in to a private copy on this computer: {d.tiers.map(t => t.label).join(', ')}. Every visit gets a new test account, and nothing in the copy can reach your live data, sign-in service or payments.</p> : <>
      <label className="field">Address<input value={c.url} placeholder="Empty: start it from the command below" onChange={e => edit({ url: e.target.value })} /></label>
      <label className="field">Start command<input value={c.devCommand} placeholder="No web page found" onChange={e => edit({ devCommand: e.target.value })} /></label>
      <label className="field">Runs in<select value={c.devRepo} onChange={e => edit({ devRepo: e.target.value })}>{!c.devRepo && <option value="">Choose</option>}{d.repos.map(r => <option key={r.path} value={r.path}>{r.name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={c.allowWrites} onChange={e => edit({ allowWrites: e.target.checked })} /><span>Let personas submit forms and save data<small>Only for a test database. Off, every request that could change data is blocked.</small></span></label></>}
    </Section>
    {foot}
    <Section title="Leave the factory"><p className="muted">Removes this project's jobs and findings from the factory. Your code, knowledge pages and Linear issues stay.</p>
      <Act className="danger" run={async () => { if (confirm(`Remove ${d.name} from the factory? Its reports and findings here are deleted for good.`)) { await api('DELETE', `/projects/${d.id}`); go('/projects') } }}>Remove {d.name}</Act></Section>
  </>
}
function OverviewTab({ d }: { d: Detail }) {
  const f = d.peek.features, open = d.findings.filter(x => x.status === 'new' && showOf(x, d.config.evidence) === 'proven'), went = d.personaRuns.filter(r => r.outcome)
  return <>
    {d.oneLiner && <p className="lead">{d.oneLiner}</p>}
    {d.early && <Note icon="core" action={<a className="button small" href={`#/p/${d.id}/project/settings`}>Change stage</a>}><b>Early version</b><small>Judged by its core, not by how close a launch is</small></Note>}
    <dl className="stats">
      {d.early && d.core ? <div><dt>Core features that work</dt><dd>{d.core.done}<small> of {d.core.of}</small></dd></div> : <div><dt>Ready to launch</dt><dd>{d.readiness === null ? '–' : `${d.readiness}%`}</dd></div>}<div><dt>Features that work</dt><dd>{f ? <>{f[0]}<small> of {f[0] + f[1] + f[2]}</small></> : '–'}</dd></div>
      <div><dt>Personas who got it done</dt><dd>{went.length ? <>{went.filter(r => r.outcome === 'achieved').length}<small> of {went.length}</small></> : '–'}</dd></div><div><dt>Open findings</dt><dd>{open.length}</dd></div>
    </dl>
    <Section title="Look at these first"><FindingLines findings={open} max={5} /></Section>
    <Section title="Latest jobs"><History d={d} runs={d.runs.slice(0, 6)} base={`/p/${d.id}/project`} /></Section>
  </>
}

/** The order the arrows walk through: the project, every step with its people, then what came out. */
const stops = (p: Overview, field: Field | null) => { const { behind } = sides(p.workflow), from = sourcesIn(p.workflow).map(s => s.id); return ['project', ...p.workflow.steps.filter(s => !behind.has(s.id) && !from.includes(s.id)).flatMap(s => [s.id, ...(s.kind === 'persona' ? visitsOf(p, s).map(v => `persona-${v.who.id}`) : s.kind === 'competitors' ? field?.rivals.map(r => `rival-${r.i}`) ?? [] : [])]), 'findings', 'linear', ...from, '+backlog', ...p.workflow.steps.filter(s => behind.has(s.id)).map(s => s.id)] }

export function Panel({ p, view, tab: asked, past, bench, wide, setWide }: { p: Overview; view: string; tab?: string; past?: number; bench: Workbench; wide: boolean; setWide: (w: boolean) => void }) {
  const { data: d, error } = useLive<Detail>(`/projects/${p.id}`)
  const field = useField(p), rival = field?.rivals.find(r => view === `rival-${r.i}`)
  const job = Number(/^job-(\d+)$/.exec(view)?.[1]) || 0, seat = Object.values(p.seats).flat().find(x => x.run === job), jobRun = job ? d?.runs.find(r => r.id === job) : undefined
  const steps = p.workflow.steps, guest = p.guests.find(g => view === `persona-${g.who.id}`), persona = guest?.who ?? p.config.personas.find(x => view === `persona-${x.id}`)
  // A job that is not in this workflow can still be read.
  const step: Step | undefined = persona ? undefined : steps.find(s => s.id === view) ?? (view in JOBS ? { id: view, type: 'job', kind: view as RunKind, title: LABEL[view as RunKind] } : undefined), mine = steps.some(s => s.id === view)
  const kind = persona ? 'persona' : step?.kind, base = `/p/${p.id}/${view}`
  const last = job ? jobRun : guest ? guest.visit.run : persona ? p.personaRuns.find(r => r.personaId === persona.id)?.run : step && step.kind !== 'persona' ? lastRun(p, step) : null
  const tabs: [string, string][] = view === 'project' ? [['report', 'Overview'], ['workflow', 'Workflow'], ['personas', 'Personas'], ['settings', 'Settings']]
    : persona ? [['report', 'Visit'], ['person', 'Person'], ['history', 'Past visits']]
    : step?.type === 'decide' || step?.type === 'wait' ? [['report', step.type === 'wait' ? 'Waiting' : 'Decision'], ['step', 'Set up']]
    : step ? [['report', (kind === 'vote' || ITEMS.has(kind!)) ? 'This time' : kind === 'persona' ? 'Who went' : kind === 'competitors' ? 'Where you stand' : 'Report'], ...(kind === 'competitors' ? [['rivals', 'Rivals'] as [string, string], ['how', 'How it found them'] as [string, string]] : []), ...(kind === 'visual' || kind === 'ux' ? [['brief', 'What it needs'] as [string, string]] : []), ['history', 'History'], ...(mine ? [['step', 'Set up'] as [string, string]] : [])] : []
  const tab = tabs.some(t => t[0] === asked) ? asked! : bench.on && mine ? 'step' : 'report'
  const order = stops(p, field), at = order.indexOf(view), title = persona?.name ?? rival?.name ?? (job ? seat?.title ?? jobRun?.about ?? `Job ${job}` : undefined) ?? step?.title ?? ({ project: p.name, findings: 'Findings', linear: 'Linear', '+backlog': 'Backlog' } as Record<string, string>)[view] ?? 'Not found'
  const sub = job ? LABEL[(seat?.kind ?? jobRun?.kind ?? 'fix') as RunKind] : persona ? persona.role : rival ? rival.workaround ? 'The usual workaround' : 'Competitor' : step ? step.type === 'decide' ? 'Decision' : noteOf(p, step) : view === 'project' ? p.stage ?? '' : ''
  const [tier, setTier] = useState(''), source = step && sourcesOf(p, bench.feeds).find(x => x.step?.id === step.id)
  const alone = () => persona ? api('POST', `/projects/${p.id}/run`, { kind: 'persona', personaId: persona.id, ...(tier ? { tier } : {}) }) : api('POST', `/projects/${p.id}/run`, mine ? { step: view } : { kind })
  const canRun = !guest && (persona || (step && step.type !== 'decide' && step.type !== 'wait')) && !busy(last), report = !d ? null : persona ? d.personaOutputs.find(r => r.params.personaId === persona.id) : step && (step.type === 'ask' || OWN.has(kind!)) ? d.askOutputs[step.id] : kind && d.outputs[kind]
  const history = d?.runs.filter(r => persona ? r.params.personaId === persona.id : step?.type === 'job' && !OWN.has(kind!) ? r.kind === kind : r.params.step === view) ?? []

  const body = !d ? error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>
    : tab === 'step' && step ? <StepEditor key={view} p={p} step={step} bench={bench} />
    : tab === 'history' ? <History d={d} runs={history} base={base} open={past} one={!!persona} />
    : view === 'project' ? tab === 'workflow' ? <WorkflowTab d={d} bench={bench} /> : tab === 'personas' ? <PersonasTab key={d.config.personas.length} d={d} /> : tab === 'settings' ? <SettingsTab d={d} /> : past ? <History d={d} runs={[]} base={base} open={past} /> : <OverviewTab d={d} />
    : view === 'linear' ? <LinearPanel d={d} bench={bench} />
    : view === '+backlog' ? <BacklogPanel d={d} bench={bench} />
    : view === 'findings' ? <><UseSource d={d} x={sourcesOf(d, bench.feeds)[0]} bench={bench} /><FindingsPanel d={d} /></>
    : step && (isMarketing(kind) || isMarketingHold(step.hold)) ? <><Now run={last} />{last?.startedAt && <OpenById key={last.id} id={last.id} />}{step.type === 'wait' && toneOf(p, step) === 'asking' && <div className="asking-box">{step.hold === 'question' ? <Reply p={p} s={step} /> : <><b>{step.hold === 'material' ? 'Goes on once you wrote a note' : 'Goes on once you answered all of these'}</b><Act className="small" run={() => api('POST', `/flows/${p.flow!.id}/answer`, { step: step.id, answer: step.hold === 'material' ? 'yes' : 'no' })}>{step.hold === 'material' ? 'Go on without' : 'Not now'}</Act></>}</div>}<MarketingPanel p={p} id={kind ?? step.hold!} /></>
    : step?.type === 'wait' ? <Waiting key={d.flow?.id} d={d} s={step} />
    : persona && tab === 'person' ? <Person d={d} persona={persona} own={!guest} />
    : rival ? d.outputs.competitors?.output && <><RivalPage o={d.outputs.competitors.output} d={d} i={rival.i} field={field!} /><a className="button compare-all" href={`#/p/${p.id}/${steps.find(s => s.kind === 'competitors')?.id ?? 'competitors'}/rivals`}>Compare all {field!.rivals.length}</a></>
    : step?.type === 'decide' ? <Decision p={p} s={step} />
    : step?.kind === 'persona' ? <People d={d} s={mine ? step : undefined} />
    : step && (kind === 'vote' || ITEMS.has(kind!)) ? <Worked d={d} s={step} />
    : job ? <Job key={job} d={d} id={job} />
    : step || persona ? <><Now run={last} />{last?.startedAt && <OpenById key={last.id} id={last.id} />}{report ? <>{last && last.id !== report.id && <p className="muted">Below is the last finished report, from {ago(report.finishedAt)}.</p>}<Report d={d} run={report} tab={tab} how={kind === 'competitors' ? `${base}/how` : undefined} /></> : !last && <Empty>{guest ? `${guest.host} asked for ${guest.who.name}, who did not come. The weekly Claude limit was reached.` : persona ? `${persona.name.split(' ')[0]} has not been sent yet.` : step?.type === 'ask' ? step.note : JOBS[kind!]?.hint}</Empty>}</>
    : <Empty>There is nothing at this address.</Empty>
  return <>
    <header className="panel-head">
      <div className="panel-title">{persona ? <Face persona={persona} state={last?.status} /> : rival ? <Mark name={rival.name} /> : view === 'project' ? <Logo p={p} size={36} /> : <span className={`glyph ${step ? toneOf(p, step) : ''}`}><Icon name={(job ? glyph(seat?.kind ?? jobRun?.kind ?? 'fix') : step ? iconOf(step) : view === 'findings' ? 'verify' : view === '+backlog' ? 'plan' : 'open') as IconName} /></span>}
        <span><h2>{title}</h2>{sub && <small>{sub}</small>}</span>
        <span className="panel-tools">
          <a className="icon-button" aria-label="Step before" aria-disabled={at < 1} href={at > 0 ? `#/p/${p.id}/${order[at - 1]}` : undefined}><Icon name="left" /></a><a className="icon-button" aria-label="Next step" aria-disabled={at < 0 || at === order.length - 1} href={at >= 0 && at < order.length - 1 ? `#/p/${p.id}/${order[at + 1]}` : undefined}><Icon name="right" /></a>
          <button className="icon-button wider" aria-label={wide ? 'Make the panel narrower' : 'Make the panel wider'} aria-pressed={wide} onClick={() => setWide(!wide)}><Icon name="wide" /></button><button className="icon-button" aria-label="Close panel" onClick={() => go(`/p/${p.id}`)}><Icon name="close" /></button></span></div>
      {last && <RunData r={last} />}
      {(tabs.length > 0 || canRun) && <div className="panel-bar"><nav className="tabs" aria-label="Parts of this panel">{tabs.map(([k, l]) => <a key={k} href={`#${base}/${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>
        {canRun && tab !== 'step' && <span className="run-actions">{persona && p.tiers.length > 0 && <select aria-label="Sign in as" value={tier || p.signsInAs[persona.id] || ''} onChange={e => setTier(e.target.value)}>{p.tiers.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select>}
          {!(kind === 'vote' || ITEMS.has(kind!)) && <Act className="small" disabled={kind === 'persona' && !p.config.personas.length} run={alone}><Icon name={last || persona ? 'again' : 'play'} size={14} />{persona ? `Send ${persona.name.split(' ')[0]}` : kind === 'persona' ? 'Send everyone' : last ? 'Run again' : 'Run now'}</Act>}
          {mine && p.flow?.status !== 'active' && <Act className="small" title="Runs this step and everything after it" run={() => api('POST', `/projects/${p.id}/flow`, { from: view })}><Icon name="play" size={14} />From here</Act>}</span>}
        {(step?.type === 'decide' || step?.type === 'wait') && mine && p.flow?.status !== 'active' && tab !== 'step' && <Act className="small" title="Runs this step and everything after it" run={() => api('POST', `/projects/${p.id}/flow`, { from: view })}><Icon name="play" size={14} />From here</Act>}</div>}
    </header>
    <div className="panel-body" key={`${view}/${tab}`}>{(tab === 'history' && !past) && <Past runs={history.toSorted((a, b) => a.createdAt - b.createdAt)} base={base} />}{source && d && tab === 'report' && <UseSource d={d} x={source} bench={bench} />}{body}</div>
  </>
}

function FindingsPanel({ d }: { d: Detail }) {
  const open = d.findings.filter(f => f.status === 'new' && showOf(f, d.config.evidence) === 'proven'), kept = d.findings.filter(f => f.status === 'accepted'), top = topIds(d.findings, [d]), first = open.filter(f => top.has(f.id))
  return <>
    <a className="button primary" href={`#/findings/${d.id}`}>Review {open.length || 'all'} finding{open.length === 1 ? '' : 's'}</a>
    {first.length > 0 && <Section title="Start with these"><FindingLines findings={first} /></Section>}
    {(['high', 'medium', 'low'] as const).map(s => { const x = open.filter(f => f.severity === s && !first.includes(f)); return x.length > 0 && <Section key={s} title={`${{ high: 'Important', medium: 'Worth doing', low: 'Small things' }[s]}, ${x.length}`}><FindingLines findings={x} max={6} /></Section> })}
    {d.counts.later > 0 && <Note icon="clock" action={<a className="button small" href={`#/findings/${d.id}`}>Open Findings</a>}>{d.counts.later} more can wait.</Note>}
    {kept.length > 0 && <Section title={`Kept, ${kept.length}`}><FindingLines findings={kept} max={6} /></Section>}
    {!d.findings.length && <Empty>Findings show up here once the analysis, a persona or the competitor job has finished.</Empty>}
  </>
}
