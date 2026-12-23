/** Personas bring in other personas: why they may, how the newcomer gets in, and how many can come. Used by the server and the page. */
import type { Guest, Persona, Run } from './types.ts'

/** To add a reason, add a line. The step's settings, the prompts and the page all read this list. */
export const REASONS = {
  refer: { label: 'Refer a friend', by: 'Referred by', when: 'you would honestly recommend it to somebody you know. Do not if you would not', way: 'its own referral or share link', comes: 'recommended it to you. You have the same kind of need, but you decide for yourself whether it is for you' },
  team: { label: 'Invite a teammate or partner', by: 'Invited by', when: 'your goal would really be done together with somebody, such as a colleague or a partner', way: 'its own way to invite a member', comes: 'wants to use it together with you. Find out whether you can see and do your part' },
  handover: { label: 'Hand over to another role', by: 'Handed over by', when: 'the next step belongs to somebody in another role, such as a client, a creator or an approver', way: 'its own way to send work or an invitation to that role', comes: 'did their part and passes the next step to you. Do your part, and notice what they should have told you' },
  opinion: { label: 'Ask for a second opinion', by: 'Asked by', when: 'you are unsure about something and would ask somebody who sees it differently before you decide', way: 'a link to what you are looking at', comes: 'is unsure and wants to know what you think. Look at the same thing with your own eyes, and do not just agree' },
} as const
export type Reason = keyof typeof REASONS
export const HOW = { link: 'With a link', code: 'With a code', email: 'By an email from the product', none: 'The product has no way' } as const
export const ARRIVAL = { worked: 'The way in worked', trouble: 'Got in with trouble', broken: 'The way in is broken', 'could not tell': 'Could not tell' } as const

const isReason = (v: unknown): v is Reason => typeof v === 'string' && v in REASONS
const cut = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** Addresses under these names belong to nobody, so nothing sent to them arrives anywhere. */
const NOBODY = /(^|\.)(example\.(com|org|net)|example|test|invalid)$/i
/** Email addresses in a text that could belong to a real person. */
export const realAddresses = (text: string) => [...text.matchAll(/[^\s@<>,;:"'()]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)].filter(m => !NOBODY.test(m[1])).map(m => m[0])

/** The page of the test copy a link leads to. Products often write their public address into links, so only the path counts. */
export function pathOf(link: unknown, home: string): string | null {
  const text = cut(link, 2000)
  if (!text) return null
  try { const u = new URL(text, home); return /^https?:$/.test(u.protocol) ? u.pathname + u.search + u.hash : null } catch { return null }
}

/** Checks what a persona asked for. What does not fit is left out, and never more than `most` come. */
export function admit(asked: unknown, o: { host: { run: number; name: string }; people: Persona[]; reasons: readonly string[]; most: number; home: string }): Guest[] {
  const out: Guest[] = []
  for (const a of Array.isArray(asked) ? asked as any[] : []) {
    if (out.length >= o.most) break
    if (!isReason(a?.reason) || !o.reasons.includes(a.reason) || !cut(a.name, 60) || !cut(a.goal, 400)) continue
    const same = o.people.find(p => p.id === a.sameAs), path = a.how === 'link' ? pathOf(a.link, o.home) : null, code = a.how === 'code' ? cut(a.code, 300) : ''
    const email = cut(a.email, 120).toLowerCase(), how = a.how === 'link' ? path ? 'link' : 'none' : a.how === 'code' ? code ? 'code' : 'none' : a.how === 'email' ? 'email' : 'none'
    const who: Persona = { id: `guest-${o.host.run}-${out.length + 1}`, name: same?.name ?? cut(a.name, 60), role: same?.role ?? cut(a.role, 120), context: same?.context ?? cut(a.context, 600), goal: cut(a.goal, 400), device: a.device === 'mobile' ? 'mobile' : 'desktop', patience: ['low', 'medium', 'high'].includes(a.patience) ? a.patience : 'medium' }
    out.push({ by: o.host.run, host: o.host.name, reason: a.reason, how, who, said: cut(a.said, 600), way: cut(a.way, 400), ...(path && { path }), ...(code && { code }), ...(/^[^\s@]+@[^\s@]+$/.test(email) && !realAddresses(email).length && { email }) })
  }
  return out
}

/** The guests that came in the same go as this job: the same step of a workflow, the same set of visits, or this one visit. */
export const cameWith = (run: Pick<Run, 'id' | 'params'>, all: Run[]) => all.filter(r => r.params.guest && (run.params.flow ? r.params.flow === run.params.flow && r.params.step === run.params.step : run.params.batch ? r.params.batch === run.params.batch : r.params.guest.by === run.id))

/** Told to a persona who may bring somebody in. */
export const mayBring = (reasons: readonly Reason[], most: number, people: Persona[]) => `
You may bring in ${most === 1 ? 'one other person' : `up to ${most} other people`}. They use this same product after you, as themselves. Do it only for a reason you would have in real life:
${reasons.map(r => `- ${r}: ${REASONS[r].when}. Look for ${REASONS[r].way}.`).join('\n')}
Bring them in the way the product offers: find it, use it, and copy the exact link or code it gives you into "broughtIn". If it asks for an email address, make one up that ends in @example.com and report that address. Nothing is ever sent to a real person here. Never invent a link or a code.
If you have a reason and the product offers no way, that is worth knowing: answer "none" for how, say where you looked, and report it as a finding if people like you would expect it.
Give the other person their own need and character. They should not repeat your visit.${people.length ? ` If one of these people fits, name them in "sameAs" instead of inventing somebody:\n${people.map(p => `- ${p.id}: ${p.name}, ${p.role}`).join('\n')}` : ''}
Nobody has to come. An empty list is right when you have no such reason.
`

const WAY: Record<Guest['how'], (g: Guest) => string> = {
  link: g => `They sent you this link: ${g.path}\nOpen it first, exactly as it is, instead of the home page.`,
  code: g => `They gave you this code from the product: ${g.code}\nFind out for yourself where it goes.`,
  email: () => 'They invited you from inside the product, which says that it sent you an email. No email arrives in this test, and that is not a fault. You know only the address they used for you, so go to the product yourself.',
  none: () => 'They found no way in the product to bring you in, so they only told you its name. Start at the home page. That there is no invitation is known already, so do not report it again.',
}
/** Told to the one who was brought in. */
export const arrival = (g: Guest) => `
${g.host} sent you here. ${g.host} ${REASONS[g.reason].comes}.
${g.said ? `What they told you: "${g.said}"\n` : ''}${WAY[g.how](g)}
The product is as they left it, so what they made or shared can be there. You have your own browser and you are not signed in.${g.how === 'none' ? '' : ' Notice whether the product knows who sent you and why, and whether that survives signing up. Record it in "arrival".'}`
