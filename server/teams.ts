/** Who takes a finding on, read from the part of the product it is about. Used by the server and the page. */
import { placeOf, type Place } from './topics.ts'
import type { Finding } from './types.ts'

export type TeamId = 'product' | 'engineering' | 'design' | 'ai' | 'growth' | 'trust'
export interface Team { id: TeamId; name: string; does: string }
export const TEAMS: Team[] = [
  { id: 'product', name: 'Product', does: 'Main features, plans and prices' },
  { id: 'engineering', name: 'Engineering', does: 'Core behaviour, billing, security, connections and code' },
  { id: 'design', name: 'Design', does: 'Look, layout, words and first steps' },
  { id: 'ai', name: 'AI', does: 'Chat, memory and what the AI makes' },
  { id: 'growth', name: 'Growth', does: 'Landing page, launch and search' },
  { id: 'trust', name: 'Trust and legal', does: 'Privacy, safety of people and rights' },
]
const OF_AREA: Record<string, TeamId> = { core: 'engineering', money: 'product', trust: 'trust', ai: 'ai', work: 'product', look: 'design', words: 'design', reach: 'growth', code: 'engineering', other: 'product' }
/** Topics that somebody else than the rest of their area takes on. */
const OF_TOPIC: Record<string, TeamId> = { billing: 'engineering', usage: 'engineering', security: 'engineering', connect: 'engineering' }
export const isTeam = (v: unknown): v is TeamId => TEAMS.some(t => t.id === v)
const by = new Map(TEAMS.map(t => [t.id, t]))

type Sorted = Pick<Finding, 'title' | 'detail' | 'kind' | 'team'>
/** Reading a text for all topics takes a moment, and a list asks for the same finding many times. */
const places = new WeakMap<object, Place>()
const place = (f: Sorted) => { let p = places.get(f); if (!p) places.set(f, p = placeOf(f)); return p }
/** The team the area leads to, whatever you chose. */
export const usualTeam = (f: Sorted): Team => { const p = place(f); return by.get(OF_TOPIC[p.topic.id] ?? OF_AREA[p.area.id])! }
export const teamOf = (f: Sorted): Team => (f.team && by.get(f.team)) || usualTeam(f)
export const teamWhy = (f: Sorted) => f.team ? 'You chose this team' : `Because it is about: ${place(f).topic.name.toLowerCase()}`
