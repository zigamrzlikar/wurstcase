/** The buttons for a step that waits for you: the answers to its question, your yes, or the end of a pause. */
import { useState } from 'react'
import { chosen } from '../../server/fields.ts'
import { isMarketingHold } from '../../server/marketing.ts'
import { answersOf } from '../../server/workflow.ts'
import { api, type Overview, type Step } from './api.ts'
import { toneOf } from './steps.ts'
import { Act } from './ui.tsx'

/** A question from the workflow. It goes on once you answered it. */
export function Reply({ p, s }: { p: Overview; s: Step }) {
  const [text, set] = useState(''), say = (answer: string) => () => api('POST', `/flows/${p.flow!.id}/answer`, { step: s.id, answer, said: text })
  return <span className="reply"><label className="field">{chosenOf(s)}<textarea rows={2} value={text} onChange={e => set(e.target.value)} /></label><span className="buttons"><Act className="small primary" disabled={!text.trim()} run={say('yes')}>Answer</Act><Act className="small" run={say('no')}>Not now</Act></span></span>
}
const chosenOf = (s: Step) => chosen<string>('wait-question', s.set, 'question')
export function Answers({ p, s, only }: { p: Overview; s: Step; /** Of the findings it asks about, the ones you let through. */ only?: number[] }) {
  const say = (answer: string) => () => api('POST', `/flows/${p.flow!.id}/answer`, { step: s.id, answer, ...(only && { only }) })
  if (s.type !== 'wait') return <span className="buttons">{answersOf(s).map((a, i) => <Act key={a} className={i ? 'small' : 'small primary'} run={say(a)}>{a}</Act>)}</span>
  if (toneOf(p, s) === 'paused') return <span className="buttons"><Act className="small" run={say('yes')}>Go on now</Act></span>
  if (s.hold === 'question') return <Reply p={p} s={s} />
  // One yes cannot stand for pieces and ideas you have not read, so these are answered one by one.
  if (isMarketingHold(s.hold)) return <span className="buttons"><a className="button small primary" href={`#/p/${p.id}/${s.id}`}>{s.hold === 'material' ? 'Write a note' : 'Look at them'}</a><Act className="small" run={say(s.hold === 'material' ? 'yes' : 'no')}>{s.hold === 'material' ? 'Go on without' : 'Not now'}</Act></span>
  const n = only?.length ?? p.flow?.state[s.id]?.offer?.length
  return <span className="buttons"><Act className="small primary" disabled={n === 0} run={say('yes')}>{n && n > 1 ? `Approve ${n}` : 'Approve'}</Act><Act className="small" run={say('no')}>Not now</Act></span>
}
