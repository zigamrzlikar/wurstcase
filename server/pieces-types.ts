/** What marketing keeps for a project between runs. */
import type { FITS, HookType, ProofLabel } from './marketing.ts'
import type { Pattern, Verdict } from './marketing-rules.ts'

export interface Fact { claim: string; url: string; read: string }
export interface Opening { type: HookType; text: string }
/** One text of a piece. A change makes a new one, and nothing is ever overwritten. */
export interface Version { n: number; openings: Opening[]; body: string; facts: Fact[]; missing: string[]; by: 'agent' | 'you'; why: string; at: number }
export interface Reading { version: number; round: number; stop: Answer; stay: Answer; believe: Answer; act: Answer; leaves: string; findings: { what: string; where: string; stands?: boolean; why?: string }[]; at: number }
export type Answer = 'yes' | 'partly' | 'no'
export interface Checked { version: number; claims: { claim: string; result: 'true' | 'wrong' | 'not checked'; says: string; url: string | null }[]; at: number }
/** What the page behind the link does with a visitor. */
export interface Landing { version: number; link: string; at: number; /** Null: it did not open. */ status: number | null; ms: number | null; tagKept: boolean; counts: string | null; promise: Answer | null; says: string; problem: string | null }
export interface Policy { version: number; platform: string; at: number; pages: { url: string; read: string }[]; findings: { what: string; rule: string; url: string | null }[]; unread: string | null }
/** One day of a paid piece, as the ad account shows it. */
export interface PaidDay { day: string; spend: number | null; impressions: number | null; clicks: number | null; accounts: number | null }
/** Numbers that were fixed before the start, so nobody moves them afterwards. */
export interface TestPlan { /** One account may cost this much. */ go: number; /** Above this it ends. */ stop: number; /** Judged once this much is spent. */ after: number }
export interface Numbers { accounts: number | null; saves: number | null; sends: number | null; views: number | null; at: number }
export interface Piece {
  id: number; projectId: string; status: 'open' | 'dropped' | 'returned'
  kind: 'post' | 'ad'; title: string; platform: string; format: string; viewer: string
  idea: number | null; /** The piece it was made from. */ from: number | null; /** The spending it belongs to, which needs its own yes. */ proposal: number | null; pattern: string | null
  versions: Version[]
  /** What it is for and how you see that, the one thing only this project could say, and what it takes to make it. */
  goal?: string; measure?: string; only?: string; production?: string
  visual: { shows: string; uses: string; size: string; words: string; alt: string } | null
  readings: Reading[]; checked: Checked | null; voice: { version: number; lines: { line: string; why: string }[]; at: number } | null
  /** Your answer, for exactly one version. */
  say: { version: number; opening: number; say: 'yes' | 'change' | 'drop'; note: string; at: number } | null
  /** When its viewer readings start to count: at the beginning, and again when you ask for a change. */
  since: number
  ready: { version: number; text: string; link: string | null; at: number } | null
  /** You took the prepared text, to post it. */
  handed?: { version: number; at: number } | null
  posted: { url: string; at: number } | null
  numbers: Numbers[]
  landing?: Landing | null; policy?: Policy | null; paid?: PaidDay[]
  createdAt: number
  /** It came from another tool, and this is its number and day there. */
  imported?: { from: string; id: string; at: string | null }
}
export interface Idea { id: number; line: string; viewer: string; platform: string; pattern: string; only: string; origin: string; proof: ProofLabel; own: boolean; links: string[]; say: 'yes' | 'no' | null; /** It is in front of you now. */ asked: boolean; offered: number; /** Its piece got no answer, so it is here again. */ back?: boolean; at: number }
export interface Hook { id: number; idea: number; type: HookType; text: string; viewer: string; rests: string; platform: string; format: string; limit: number | null; evidence: string | null; missing: boolean; chosen: boolean; why: string; at: number }
/** Something that costs money, changes the product or sets the course. Nothing happens before you say yes. */
export interface Proposal { id: number; kind: 'strategy' | 'ads' | 'promote' | 'message' | 'creators' | 'openings' | 'share'; title: string; detail: string; points: [string, string][]; people?: { name: string; url: string; why: string; message: string; followers?: number | null }[]; test?: TestPlan; /** Null: nothing is spent. Empty: a budget is still missing. */ budget: string | null; say: 'yes' | 'no' | null; at: number; saidAt?: number }
/** A test somebody prepared elsewhere. It is only kept here: nothing in this program can start it, and reading it answers nothing. */
export interface PreparedTest { id: string; title: string; /** What each part still waits for, so that no single yes covers all of it. */ waits: string[]; text: string; at: number; imported: { from: string; id: string; at: string | null } }
export interface Viewer { id: string; name: string; who: string; platform: string; pains: string[]; stops: string; leaves: string; doubts: string; acts: string; /** In one sentence, and how long they give a piece. */ short?: string; patience?: string; corrected?: string }
/** An account that is followed, to see what does far better than usual. */
export interface Watched { name: string; platform: string; url: string; why: string; format: string | null; median: number | null; posts: number; read: number; since: number; newest: { url: string; title: string; times: number; at: number } | null; unreadable: string | null }
/** How a platform suits this project. */
export interface Fit { platform: string; fit: keyof typeof FITS; viewers: string[]; make: string; pace: string; signal: string; why: string; read: number }
/** Pieces that belong together, with days and a line for the budget. It plans and starts nothing. */
export interface Campaign { id: number; title: string; goal: string; from: string; to: string; budget: string; pieces: { id: number; day: string }[]; at: number }
/** An idea for a product in a market, with its own score. */
export interface MarketIdea { n: number; title: string; forWhom: string; what: string; parts: Record<string, number | null>; score: number | null; verdict: Verdict; repair: string; best: boolean; say: 'yes' | 'no' | null; handed: { project: string; name: string; at: number } | null }
/** A market somebody thought about, and what the newest research said. */
export interface Market { id: number; name: string; start: 'nothing' | 'market' | 'idea'; idea: string; door: string | null; pays: string; sign: string; url: string | null; /** Why it was one of the three kept. */ kept: string | null; run: number | null; verdict: Verdict | null; score: number | null; read: number | null; ideas: MarketIdea[]; at: number }
/** What market research handed over to a project. */
export interface Handover { market: string; idea: string; from: string; at: number; documents: { brief: string; requirements: string; test: string; build: { goal: string; phases: { name: string; outcome: string; tasks: { title: string; detail: string; done: string; priority: string; effort: string }[] }[] }; marketing: string } }
/** One answer of a person. The log only grows. */
export interface Decision { id: number; projectId: string; who: string; what: string; about: string; piece?: number; version?: number; note?: string; at: number }
export interface Desk {
  /** The public address of the product, for links. */
  address: string
  /** Your own rules, on top of the brief. */
  rules: string; budget: string; goal: string
  /** The market to research, and the replies you pasted. */
  market: string; replies: string
  /** Sign-ups are counted where a look at the page cannot see it. */
  counted: boolean
  markets: Market[]; handover: Handover | null
  /** What the step "Your own step" should do. */
  wish: string
  notes: { id: number; text: string; /** The question it answers. */ asked?: string; at: number }[]
  ideas: Idea[]; hooks: Hook[]; proposals: Proposal[]; tests?: PreparedTest[]; viewers: Viewer[]; patterns: Pattern[]
  watch: Watched[]; fits: Fit[]; campaigns: Campaign[]
  /** Who is not spoken to, and who is never a target. */
  leftOut: string[]
  /** The last number given to an idea, a hook, a note or a proposal. */
  last: number
}
