import { useState, type ReactNode } from 'react'
import { ago, api, LABEL, STATUS, type Finding, type Overview } from './api.ts'
import { Face } from './brand.tsx'
import { OpenById, StartFix } from './Crew.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { planWaits } from '../../server/plan.ts'
import { Act, Lead, More, Note, Points, RunLog, Steps, Toggle } from './ui.tsx'

const NO_CHANGE = { opened: '', not_there: 'The code on GitHub does not have this problem', too_big: 'Too big, or needs a decision from you', unclear: 'No cause found', cloud: '' }
const CHECK = { passed: ['check', 'Passed', 'good'], failed: ['close', 'Failed', 'bad'], 'failed before': ['blocked', 'Failed before this change too', ''], none: ['dot', 'No checks to run', ''] } as const
const PR = { open: ['Open', 'is-live'], merged: ['Merged', 'good'], closed: ['Closed', ''] } as const

export type Tone = 'good' | 'bad' | 'warn' | 'is-live' | ''
export const Pill = ({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) => <span className={`pill-tag ${tone}`}>{icon ? <Icon name={icon} size={12} /> : <i />}{children}</span>
/** The state of a pull request in one or two words. */
export const PrState = ({ state, short }: { state: keyof typeof PR; short?: boolean }) => <Pill tone={PR[state][1]}>{short ? `PR ${PR[state][0].toLowerCase()}` : PR[state][0]}</Pill>
/** One stage on the way of a finding: a band that says how it stands, what happened, and what you can do. */
export const Stage = ({ mark, title, sub, state, children, actions }: { mark: ReactNode; title: ReactNode; sub?: ReactNode; state?: ReactNode; children?: ReactNode; actions?: ReactNode }) => <section className="stage">
  <header>{mark}<span><h3>{title}</h3>{sub && <small>{sub}</small>}</span>{state}</header>
  {children && <div className="stage-body">{children}</div>}
  {actions && <footer>{actions}</footer>}
</section>
export const Mark = ({ icon }: { icon: IconName }) => <span className="glyph"><Icon name={icon} size={14} /></span>

const RESULT = { fixed: ['Fixed', 'good', 'check'], still_there: ['Still there', 'bad', 'close'], could_not_tell: ['Could not tell', 'warn', 'ask'], met: ['Met it too', 'bad', 'persona'], not_met: ['Did not meet it', 'good', 'check'] } as const
/** What somebody met when they used the product: the result first, then what they saw, then how they got there. */
export function Reviewed({ p, who, result, title, at, saw, steps, wish, shot, run, broke = [], stale, actions }: { p?: Overview; who: string; result: keyof typeof RESULT; title: string; at: number; saw: string; steps: string; wish?: string; shot: string | null; run: number; broke?: string[]; stale?: boolean; actions?: ReactNode }) {
  const name = who.split(',')[0], role = who.slice(name.length + 1).trim(), persona = [...p?.config.personas ?? [], ...p?.guests.map(g => g.who) ?? []].find(x => x.name === name), [label, tone, icon] = RESULT[result], src = `/api/shots/${run}/${shot}`
  return <Stage mark={persona ? <Face persona={persona} /> : <Mark icon="persona" />} title={title} sub={<>{name}{role && `, ${role}`}, {ago(at)}</>} state={<Pill tone={tone} icon={icon}>{label}</Pill>} actions={actions}>
    {stale && <Note icon="clock">The fix changed after this review.</Note>}
    {saw && <div className="part"><h4>What {name} saw</h4><Lead>{saw}</Lead></div>}
    {shot && <a className="stage-shot" href={src} target="_blank" rel="noreferrer"><img loading="lazy" src={src} alt={`What ${name} saw`} /><span className="button small">Full picture<Icon name="out" size={12} /></span></a>}
    {wish && <div className="part"><h4>What {name} wished for</h4><p>{wish}</p></div>}
    {broke.length > 0 && <div className="part"><h4>Also noticed around it</h4><Points tone="warn" items={broke} /></div>}
    {steps && <div className="part"><h4>What {name} did</h4><Steps>{steps}</Steps></div>}
  </Stage>
}

function Pull({ pr, many }: { pr: NonNullable<Finding['fix']>['prs'][number]; many: boolean }) {
  const [open, set] = useState(false)
  return <div className="pull">
    <a className="pull-link" href={pr.url} target="_blank" rel="noreferrer"><span><b>{many ? pr.github.split('/').pop() : 'Pull request'} <span className="num">#{pr.number}</span></b><small className="num">{pr.github}, into {pr.base}</small></span><PrState state={pr.state} /><Icon name="out" size={13} /></a>
    {pr.files.length > 0 && <div className="pull-files"><Toggle open={open} set={set}>{pr.files.length} {pr.files.length === 1 ? 'file' : 'files'} changed</Toggle>{open && <ul>{pr.files.map(x => { const at = x.lastIndexOf('/') + 1; return <li key={x} title={x}><span>{x.slice(0, at)}</span><b>{x.slice(at)}</b></li> })}</ul>}</div>}
  </div>
}

/** One finding's way to a draft pull request, and what the persona said when they tried the change. */
export function Fixing({ f, p, can }: { f: Finding; p?: Overview; can?: boolean }) {
  const { fix, working } = f, open = fix?.prs.some(x => x.state === 'open'), r = fix?.retest, may = !working && can && !planWaits(f) && f.status !== 'dismissed'
  const retest = () => api('POST', `/findings/${f.id}/retest`)
  if (f.kind === 'launch' || (!fix && !working && (!can || f.status === 'dismissed'))) return null
  const told = fix && (fix.summary || fix.prs.length > 0), [summary = '', ...later] = fix?.summary.split('\n\n').filter(Boolean) ?? [], checks = fix?.checks ?? [], passed = checks.filter(c => c.result === 'passed').length, ran = checks.filter(c => c.result !== 'none').length, bad = checks.filter(c => c.result === 'failed').length, many = new Set(checks.map(c => c.repo)).size > 1
  const again = may && open && <Act run={retest}>Try it again</Act>
  return <>
    {working && <Stage mark={<Mark icon={working.kind === 'fix' ? 'fix' : working.kind === 'propose' ? 'plan' : 'persona'} />} title={working.kind === 'fix' ? 'Writing the fix' : working.kind === 'retest' ? 'Trying the changed product' : LABEL[working.kind]} state={<Pill tone="is-live">{STATUS[working.status]}</Pill>}><OpenById id={working.runId} /><RunLog key={working.runId} id={working.runId} open={working.status === 'running'} /></Stage>}
    {(told || fix?.error || may) && <Stage mark={<Mark icon="fix" />} title="Fix" sub={fix?.title || (!fix && 'Written on a branch and opened as a draft') || undefined}
      state={fix && told && (fix.prs.length ? bad > 0 && <Pill tone="bad" icon="close">{bad} {bad === 1 ? 'check' : 'checks'} failed</Pill> : <Pill tone={fix.cloud?.state === 'working' ? 'is-live' : ''}>{fix.cloud?.state === 'working' ? 'In the cloud' : 'No change made'}</Pill>)}
      actions={may && <><StartFix id={f.id}>{open ? 'Improve the fix' : fix ? 'Start the fix again' : 'Fix and open a draft pull request'}</StartFix>{!r && again}</>}>
      {(told || fix?.error) && <>
        {!working && fix?.error && <p className="error">{fix.error}</p>}
        {fix?.cloud && !fix.prs.length && <p><b>{fix.cloud.state === 'silent' ? 'No pull request came back from the cloud within a day.' : 'An agent in the cloud works on it.'}</b></p>}{fix?.cloud?.url && !fix.prs.length && <a className="button small" href={fix.cloud.url} target="_blank" rel="noreferrer">Open its session<Icon name="out" size={13} /></a>}
        {told && fix.result !== 'opened' && fix.result !== 'cloud' && <p><b>{NO_CHANGE[fix.result]}.</b></p>}
        {summary && <Lead>{summary}</Lead>}
        {later.length > 0 && <div className="part"><h4>Changed since</h4><ol className="did">{later.map(s => <li key={s}><More>{s.replace(/^Then: /, '')}</More></li>)}</ol></div>}
        {fix && fix.prs.length > 0 && <div className="pulls">{fix.prs.map(x => <Pull key={x.url} pr={x} many={fix.prs.length > 1} />)}</div>}
        {fix?.test && <div className="part"><h4>Failing test first</h4><ul className="checks"><li className={fix.test.result === 'shown' ? 'good' : ''}><Icon name={fix.test.result === 'shown' ? 'check' : 'dot'} size={13} /><span>{fix.test.result === 'shown' ? <code>{fix.test.file}</code> : 'No test shows this problem'}</span>{fix.test.result === 'shown' && <em>Fails without the fix, passes with it</em>}</li></ul><p>{fix.test.why}</p></div>}
        {checks.length > 0 && <div className="part"><h4>Checks {ran > 0 && <span>{passed} of {ran} passed</span>}</h4><ul className="checks">{checks.map(c => { const [icon, label, tone] = CHECK[c.result]; return <li key={c.repo + c.command} className={tone}><Icon name={icon} size={13} /><span>{c.command ? <code>{c.command}</code> : c.repo}{many && c.command && <small>{c.repo}</small>}</span><em>{label}</em></li> })}</ul></div>}
        {!working && !!fix?.runId && <OpenById id={fix.runId} />}
      </>}
    </Stage>}
    {r && <Reviewed p={p} title="Follow-up review" who={r.who} result={r.verdict} at={r.at} saw={r.saw} steps={r.steps} shot={r.shot} run={r.runId} broke={r.broke} stale={fix!.at > r.at} actions={again} />}
  </>
}
