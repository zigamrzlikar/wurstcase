/** When a plan is needed before anything is built, and which plans wait for a yes. Used by the server and the page. */
import type { Finding, Plan, Settings } from './types.ts'

export const PLANS: [value: Settings['plans'], label: string, hint: string][] = [
  ['S', 'Every plan', 'Nothing is built before you have read how.'],
  ['M', 'Medium and large', 'Small jobs start by themselves.'],
  ['L', 'Only large', 'Small and medium jobs start by themselves.'],
  ['never', 'None', 'The agent still plans first, and then builds without waiting.'],
  ['off', 'No plans', 'The agent builds at once, without a plan.'],
]
export const TOUCHES: Record<Plan['touches'][number], string> = { data: 'Changes stored data', access: 'Sign-in or permissions', money: 'Payments', private: 'Private data' }
const SIZE = { S: 1, M: 2, L: 3 }, NAME = { S: 'small', M: 'medium', L: 'large' }

/** Why this plan waits for you, or null when it may go ahead. */
export function holdsFor(p: Pick<Plan, 'size' | 'touches' | 'question'>, limit: Settings['plans']): string | null {
  if (limit === 'never' || limit === 'off') return null
  if (p.question) return 'It has a question for you'
  if (p.touches.length) return `It touches something sensitive: ${p.touches.map(t => TOUCHES[t].toLowerCase()).join(', ')}`
  return SIZE[p.size] >= SIZE[limit] ? `It is a ${NAME[p.size]} job` : null
}
const open = (f: Finding) => !!f.fix?.prs.some(p => p.state === 'open')
/** Its plan is written and nobody has said yes. */
export const planWaits = (f: Finding) => !!f.work?.plan && !f.work.plan.ok && !open(f)
/** An agent has to say how before it builds. A change that is already open is only improved. */
export const needsPlan = (f: Finding, limit: Settings['plans']) => limit !== 'off' && !open(f) && !f.work?.plan
/** What to check when it is done: from the plan, or from the step that worked out what is right. */
export const acceptOf = (f: Finding) => f.work?.plan?.accept.length ? f.work.plan.accept : f.work?.spec?.accept ?? []
