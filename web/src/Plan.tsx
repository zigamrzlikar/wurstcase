/** How an agent wants to build something, and your word on it before it does. */
import { useState } from 'react'
import { planWaits, TOUCHES } from '../../server/plan.ts'
import { ago, api, type Finding } from './api.ts'
import { Mark, Pill, Stage } from './Fixing.tsx'
import { Icon } from './Icon.tsx'
import { Act, EFFORT, Lead, Note, Points } from './ui.tsx'

const CHANGES = ['Make it smaller', 'Keep the look as it is', 'Do not touch stored data', 'Explain it more simply', 'Suggest another way']

export function Planned({ f }: { f: Finding }) {
  const [open, setOpen] = useState(false), [picked, setPicked] = useState<string[]>([]), [text, setText] = useState(''), plan = f.work?.plan
  if (!plan) return null
  const say = (what: string, note?: string) => () => api('POST', `/findings/${f.id}/plan`, { say: what, note }), waits = planWaits(f) && !f.working && f.status !== 'dismissed', note = [...picked, text.trim()].filter(Boolean).join('. ')
  return <Stage mark={<Mark icon="plan" />} title="The plan" sub={ago(plan.at)} state={waits ? <Pill tone="warn" icon="ask">Waits for your yes</Pill> : plan.ok ? <Pill tone="good" icon="check">{plan.ok === 'you' ? 'You said yes' : 'Went ahead by itself'}</Pill> : undefined}
    actions={waits && <div className="plan-acts"><div className="buttons"><Act className="primary" run={say('yes')}>Build it like this</Act><button aria-expanded={open} onClick={() => setOpen(!open)}>Change the plan</button><Act run={say('drop')}>Not now</Act></div>
      {open && <div className="plan-change"><div className="chs" role="group" aria-label="What should be different">{CHANGES.map(c => <button key={c} type="button" aria-pressed={picked.includes(c)} onClick={() => setPicked(picked.includes(c) ? picked.filter(x => x !== c) : [...picked, c])}>{c}</button>)}</div>
        <label className="field">In your own words<textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={plan.question ? 'Your answer to its question, or anything else' : 'Optional'} /></label><Act className="primary" disabled={!note} run={async () => { await say('change', note)(); setOpen(false); setPicked([]); setText('') }}>Plan it again</Act></div>}</div>}>
    {waits && plan.why && <Note icon="ask">{plan.why}.</Note>}
    <Lead>{plan.approach}</Lead>
    <div className="tags"><span className="tag">{EFFORT[plan.size]}</span>{plan.touches.map(t => <span key={t} className="tag warn">{TOUCHES[t]}</span>)}{plan.files.length > 0 && <span className="tag">{plan.files.length} {plan.files.length === 1 ? 'file' : 'files'}</span>}</div>
    {plan.question && <div className="part"><h4>For you to decide</h4><p>{plan.question}</p></div>}
    <div className="part"><h4>What changes</h4><ol className="plan-steps">{plan.steps.map(s => <li key={s}>{s}</li>)}</ol></div>
    <div className="part"><h4>Done when</h4><Points tone="good" items={plan.accept} /></div>
    {plan.files.length > 0 && <details className="plan-files"><summary><Icon name="right" size={13} />Files it would change</summary><ul>{plan.files.map(x => <li key={x}><code>{x}</code></li>)}</ul></details>}
  </Stage>
}
