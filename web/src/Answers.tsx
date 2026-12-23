/** The buttons for a step that waits for you: the answers to its question, your yes, or the end of a pause. */
import { answersOf } from '../../server/workflow.ts'
import { api, type Overview, type Step } from './api.ts'
import { toneOf } from './steps.ts'
import { Act } from './ui.tsx'

export function Answers({ p, s, only }: { p: Overview; s: Step; /** Of the findings it asks about, the ones you let through. */ only?: number[] }) {
  const say = (answer: string) => () => api('POST', `/flows/${p.flow!.id}/answer`, { step: s.id, answer, ...(only && { only }) })
  if (s.type !== 'wait') return <span className="buttons">{answersOf(s).map((a, i) => <Act key={a} className={i ? 'small' : 'small primary'} run={say(a)}>{a}</Act>)}</span>
  if (toneOf(p, s) === 'paused') return <span className="buttons"><Act className="small" run={say('yes')}>Go on now</Act></span>
  const n = only?.length ?? p.flow?.state[s.id]?.offer?.length
  return <span className="buttons"><Act className="small primary" disabled={n === 0} run={say('yes')}>{n && n > 1 ? `Approve ${n}` : 'Approve'}</Act><Act className="small" run={say('no')}>Not now</Act></span>
}
