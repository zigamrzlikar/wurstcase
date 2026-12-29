import type { Phase } from './early.ts'
import type { Reason } from './guests.ts'
import type { MilestoneId } from './milestones.ts'
import type { TeamId } from './teams.ts'

export type RunKind = 'index' | 'analyse' | 'document' | 'plan' | 'persona' | 'competitors' | 'complaints' | 'verify' | 'visual' | 'ux' | 'pick' | 'vote' | 'fix' | 'retest' | 'notify' | 'intake' | 'tryout' | 'expect' | 'critique' | 'compare' | 'propose' | 'core' | 'ask' | 'decide' | 'direction'
  | 'm-market' | 'm-landing' | 'm-policy' | 'm-brief' | 'm-words' | 'm-viewers' | 'm-platforms' | 'm-watch' | 'm-ads' | 'm-signals' | 'm-teardown' | 'm-answers' | 'm-strategy' | 'm-ideas' | 'm-formats' | 'm-hooks' | 'm-drafts' | 'm-adverts' | 'm-visuals' | 'm-reuse' | 'm-facts' | 'm-reading' | 'm-doubt' | 'm-voice' | 'm-publish' | 'm-results' | 'm-promote' | 'm-tests' | 'm-moments' | 'm-replies' | 'm-people' | 'm-own'
export type RunStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
export type FindingStatus = 'new' | 'accepted' | 'dismissed'
export type Trigger = 'enrolment' | 'manual' | 'schedule'

/** What you chose in the set-up of one step. Which settings a step has is listed in fields.ts. */
export type Choice = string | number | boolean | string[]
export type Choices = Record<string, Choice>

/** One step of a project's workflow. What it does depends on its type; the other fields stay empty. */
export interface Step {
  id: string; type: 'job' | 'ask' | 'decide' | 'wait'; title: string
  /** For a job: which one. */
  kind?: RunKind
  /** Extra wishes for this step, added to what the job already asks. For 'ask' this is the whole request. */
  note?: string
  /** Only these personas. Empty means everyone. */
  personas?: string[]
  /** How often the step runs in a row. */
  times?: number
  /** Skip it when it finished within this many days. */
  skipDays?: number
  /** Go on with the next steps even if this one fails. */
  carryOn?: boolean
  /** For 'ask': what Claude may look at. */
  looks?: Looks
  /** Its own settings, only where they differ from the usual. */
  set?: Choices
  /** For a decision: who decides, on what, and the possible answers. Rules answer Yes or No. */
  by?: 'rule' | 'claude' | 'me' | 'type'; rule?: Rule; answers?: string[]
  /** For a decision by type: which kinds of work go along which answer. One without kinds takes the rest. */
  groups?: Group[]
  /** For a decision that can go back: how many times at most. */
  max?: number
  /** For a step that waits: for your yes, some hours, a time of the day, until you looked through the open changes, or for your part in marketing. */
  hold?: Hold
}
export type Hold = 'approve' | 'for' | 'until' | 'changes' | 'ideas' | 'material' | 'pieces' | 'question'
export interface Group { answer: string; kinds: string[] }
/** What a step you wrote may look at. */
export type Looks = 'code' | 'web' | 'both' | 'product'
export type Fact = 'codeChanged' | 'hasWeb' | 'readiness' | 'working' | 'openImportant' | 'proven' | 'newFindings' | 'reached' | 'core' | 'missing' | 'complaints' | 'visual' | 'ux' | 'picked' | 'fixed'
/** What a kind of product needs from its design, found out before anything is judged. */
export interface Brief { category: string; productType: string; moment: string; experience: string; needs: { need: string; why: string; seenIn: string }[]; look: string; /** Where it was told to look. Absent: the usual places. */ from?: string; references: { name: string; url: string; from: string; lesson: string; picture?: string }[]; runId: number; at: number }
export interface Rule { fact: Fact; op: 'atLeast' | 'below'; value: number }
/** From one step to the next. Leaving a decision it carries the answer. `back` returns to an earlier step. */
export interface Link { from: string; to: string; answer?: string; back?: boolean }
export interface Workflow { steps: Step[]; links: Link[] }
/** Where you put a step on the canvas. */
export interface Place { x: number; y: number }

export type StepStatus = 'waiting' | 'running' | 'asking' | 'paused' | 'done' | 'failed' | 'skipped'
export interface StepState { status: StepStatus; runs: number[]; round: number; answer?: string; why?: string; loops?: number; at?: number; /** After sorting by type: the findings that went along each answer. */ sorted?: Record<string, number[]>; /** While it is paused: when it goes on. */ until?: number; /** The findings you are asked about, and then the ones you let through. */ offer?: number[]; let?: number[] }
/** One trip through a workflow, with the workflow as it was when it started. */
export interface Flow { id: number; projectId: string; workflow: Workflow; suggested: boolean; state: Record<string, StepState>; status: 'active' | 'done' | 'failed' | 'cancelled'; trigger: Trigger; createdAt: number; finishedAt: number | null }

export interface Repo { name: string; path: string }

export interface Persona {
  id: string; name: string; role: string; goal: string; context: string
  device: 'desktop' | 'mobile'; patience: 'low' | 'medium' | 'high'
  /** The plan or kind of account they sign in with, where the factory has a testbed for the product. */
  tier?: string
  /** The complaints of real people this persona stands for. Empty for one invented from the code. */
  pains?: string[]
}
export interface Tier { id: string; label: string }
/** Somebody another persona brought in during a visit. They use the same private copy, right after that visit. */
export interface Guest {
  /** The visit that brought them in, and who that was. */
  by: number; host: string
  reason: Reason; how: 'link' | 'code' | 'email' | 'none'; path?: string; code?: string
  /** The made-up address they were invited with. */
  email?: string
  who: Persona; said: string
  /** Where in the product the host found the way in, or looked for one. */
  way: string
}

export interface ProjectConfig {
  /** Folder name in the knowledge base, or null to keep documentation inside the factory. */
  bundle: string | null
  /** 'folder' reads your working folder, uncommitted work included. 'remote' reads the newest main branch on GitHub. */
  source: 'folder' | 'remote'
  /** Where personas open the product. Empty means: start the dev server. */
  url: string
  /** Command that starts the product locally, and the repository it runs in. */
  devCommand: string
  devRepo: string
  /** The idea in your words. Empty: the analysis works it out. */
  idea: string
  /** Whether it is still early. 'auto' leaves that to the analysis. */
  phase: Phase
  /** Lets personas send data (forms, sign-ups). Off: every request that is not a read is blocked. */
  allowWrites: boolean
  /** Sources the building steps leave alone: 'discover', 'linear', 'github' or one of your own. */
  skips: string[]
  linearTeamId: string
  linearProjectId: string
  autoPush: boolean
  /** Start from real complaints, and check every finding before it counts. */
  evidence: boolean
  /** Where you chose to take the product after a direction review, or null. */
  direction: Course | null
  /** When you last said not now to a suggested direction review. */
  directionLater: number
  /** Days between automatic runs. 0 turns a job off. */
  schedule: { refresh: number; persona: number; competitors: number; complaints: number }
  /** How many small jobs get done in a week, for the timeline. 0: on hold. */
  pace: number
  /** The day you want a milestone by, as YYYY-MM-DD. */
  targets: Partial<Record<MilestoneId, string>>
  /** Marketing that comes round again every week. */
  again: Again
  /** Similar products you want in every comparison, or in none. */
  rivals: RivalChoice[]
  personas: Persona[]
  /** Your own workflow, or null to use the one suggested for this project. */
  workflow: Workflow | null
  /** Where you put the steps, or null to have them arranged. Moving them does not make the workflow your own. */
  places: Record<string, Place> | null
}

export interface RivalChoice { name: string; url: string; say: 'in' | 'out'; at: number }

export interface Project { id: string; name: string; repos: Repo[]; config: ProjectConfig; paused: boolean; createdAt: number }

export interface Run {
  id: number; projectId: string; kind: RunKind; status: RunStatus; trigger: Trigger
  params: { guest?: Guest; /** Visits that were started together. */ batch?: number; flow?: number; step?: string; note?: string; personaId?: string; tier?: string; findingId?: number; ballot?: number; /** The piece of marketing it is about, and what you want changed. */ piece?: number; change?: string; set?: Choices; [k: string]: unknown }
  createdAt: number; startedAt: number | null; finishedAt: number | null
  error: string | null; cost: number; output: any
  /** The agents that worked on it, in order. */
  threads: Thread[]
}

/** One conversation with an agent, as its own program keeps it. */
export interface Thread { /** Null when it was not saved, because it holds a sign-in. */ id: string | null; agent: AgentId; model: string; effort: string; cwd: string; at: number }

export interface RunEvent { id: number; runId: number; ts: number; type: string; text: string }

export interface Quote { text: string; from: string; url: string; date: string; item: string }
/** A problem real people wrote about, in public, about products like this one. */
export interface Pain { id: string; title: string; who: string; situation: string; workaround: string; test: string; quotes: Quote[]; people: number }
export type Verdict = 'confirmed' | 'opinion' | 'chore' | 'not_there' | 'duplicate' | 'unclear'
/** What it costs the person who runs into it, and how many do. Judged side by side once a set of checks is done. */
export type Harm = 'danger' | 'money' | 'blocked' | 'misled' | 'slowed' | 'cosmetic'
export type Reach = 'most' | 'some' | 'few' | 'staff'
export interface Proof { harm?: Harm; reach?: Reach; verdict: Verdict; steps: string; saw: string; code: string; duplicateOf: number | null; runId: number; at: number; was?: string }

export interface PullRequest { repo: string; github: string; number: number; url: string; branch: string; base: string; commit: string; files: string[]; state: 'open' | 'merged' | 'closed' }
export interface Check { repo: string; command: string; result: 'passed' | 'failed' | 'failed before' | 'none' }
/** The test that fails on the old code and passes on the change, or why there is none. */
export interface ShownBy { result: 'shown' | 'none'; repo: string; file: string; command: string; /** What it checks, or the reason there is no test. */ why: string }
/** What the persona met when they tried the changed product. */
export interface Retest { verdict: 'fixed' | 'still_there' | 'could_not_tell'; who: string; same: boolean; steps: string; saw: string; shot: string | null; broke: string[]; commits: string[]; runId: number; at: number }
export interface Fix { result: 'opened' | 'not_there' | 'too_big' | 'unclear' | 'cloud'; branch: string; prs: PullRequest[]; title: string; summary: string; where: string; checks: Check[]; /** Missing on changes from before tests came first. */ test?: ShownBy; retest: Retest | null; error: string | null; runId: number; at: number; cloud?: CloudWork }
/** An agent that works outside this computer. Its pull request is found by a mark in the text. */
export interface CloudWork { url: string | null; repo: string; github: string; at: number; state: 'working' | 'opened' | 'silent' }

/** One proposal for how something could look: a drawn page, a picture somebody gave, or only words. */
export interface Candidate { id: number; title: string; idea: string; by: string; file: string | null; /** What `file` would look like for real. */ picture?: Picture; /** The real screen it changes. Without it the design is a new screen. */ now?: Now; at: number }
/** What a design changes on a screenshot of the product. `sketch`: the drawn page is needed to see where new parts go. */
export interface Now { shot: string; changes: string[]; sketch: boolean }
/** A realistic picture of a drawn page, and where on it something leads to another screen, in parts of its width and height. */
export interface Picture { file: string; spots: Spot[] }
export interface Spot { to: number; says: string; x: number; y: number; w: number; h: number }
export interface Vote { who: string; pick: number | 'neither'; why: string; at: number }
export interface Round { pair: [number, number]; votes: Vote[]; winner: number | 'neither' | null }
/** Proposals for one finding, compared two at a time until one is left. */
export interface Ballot {
  id: number; projectId: string; findingId: number; flow: number | null; step: string | null
  /** making: the next proposal is being drawn. stuck: that failed, so you decide how to go on. */
  status: 'making' | 'open' | 'stuck' | 'decided' | 'stopped'
  device: 'desktop' | 'mobile'; candidates: Candidate[]; rounds: Round[]; /** Handed in by people, still to be compared. */ queue: number[]
  champion: number | null; limit: number; implement: boolean; note: string; error: string | null; /** Why the newest drawing has no realistic picture. */ plain?: string | null; createdAt: number; finishedAt: number | null
}
export interface Voter { id: string; name: string }
/** Somewhere messages can go. The address itself is kept with the other secrets. */
export interface Connection { id: string; name: string; type: 'slack' | 'discord' | 'webhook' }

/** Another tool that requests come from. Its token is kept with the other secrets. */
export interface Feed { id: string; name: string; type: 'jira' | 'list' | (string & {}); url: string; user?: string }
/** One request as another tool tells it. */
export interface Item { key: string; title: unknown; text: unknown; kind: string; severity: Finding['severity']; url: string | null; state: unknown; people?: number }
export interface Origin { feed: string | null; type: Feed['type'] | 'hand'; name: string; key: string; url: string | null; state: string | null; at: number; people?: number }

/** Jobs that work on one finding. */
export type ItemKind = 'propose' | 'fix' | 'retest' | 'tryout' | 'expect' | 'critique' | 'compare'
/** A persona who used the product as it is, to see whether they meet it too. */
export interface Try { personaId: string; who: string; result: 'met' | 'not_met' | 'could_not_tell'; steps: string; saw: string; wish: string; shot: string | null; runId: number; at: number }
export interface Spec { behaviour: string; why: string; accept: string[]; where: string; question: string; runId: number; at: number }
export interface Review { verdict: 'good' | 'change' | 'drop'; says: string; changes: string[]; who: string; runId: number; at: number }
export interface Compare { verdict: 'better' | 'same' | 'worse' | 'could_not_tell'; before: string; after: string; shotBefore: string | null; shotAfter: string | null; who: string; runId: number; at: number }
/** How an agent wants to build it, before it does. `ok` says who let it go ahead; until then it waits. */
export interface Plan {
  approach: string; steps: string[]; accept: string[]; files: string[]; size: 'S' | 'M' | 'L'; touches: ('data' | 'access' | 'money' | 'private')[]; question: string
  ok: 'you' | 'size' | null; /** Why it waits. */ why: string
  /** The settings of the build that asked for it. */
  set?: Choices; runId: number; at: number
}
/** What the steps on the way found out about a finding. */
export interface Work { tries: Try[]; spec: Spec | null; review: Review | null; compare: Compare | null; plan?: Plan | null }
/** Another report of the same thing, which was merged into this one. */
export interface Also { id: number; title: string; kind: string; source: string; origin: Origin | null; createdAt: number }

export interface Finding {
  id: number; projectId: string; runId: number; source: string; kind: string; title: string
  detail: string; evidence: string; suggestion: string; severity: 'high' | 'medium' | 'low'; effort: 'S' | 'M' | 'L'
  status: FindingStatus; createdAt: number; seen: number
  proof: Proof | null; pain: Pain | null; fix: Fix | null
  /** Where it came from, if the factory did not find it itself. */
  origin: Origin | null
  work: Work | null
  /** Something the idea does not work without. */
  core: boolean
  /** The product offers it already, and it still has to be built. */
  promised: boolean
  /** Set aside: until the core of an early product works, or because it does not fit the direction you chose. */
  later: boolean
  /** How it fits the direction you chose. Null without one, or when it makes no difference. */
  course: 'serves' | 'off' | null
  /** Only where you chose them yourself. Otherwise they follow from what the finding is about and how much it matters. */
  team?: TeamId | null; milestone?: MilestoneId | null
  /** The finding this one was merged into. Lists leave it out then. */
  into: number | null
  /** What was merged into this one. */
  also: Also[]
  /** Findings you said are not the same as this one. */
  apart: number[]
  /** The fix or retest that is waiting or running for it now. */
  working?: { runId: number; kind: ItemKind; status: RunStatus }
  /** The vote about how it should look, if there is one. */
  ballot?: { id: number; status: Ballot['status']; title: string | null }
  linearId: string | null; linearIdentifier: string | null; linearUrl: string | null; linearState: string | null; linearDone: boolean
}

/** What a direction review concludes. unknown: there is not enough evidence to say. */
export type Call = 'keep' | 'narrow' | 'redesign' | 'change' | 'unknown'
/** Something the factory knows about a product that a review may point at. `ref` is its name in a review. */
export interface Source { ref: string; kind: 'finding' | 'request' | 'complaint' | 'rival' | 'visit' | 'review'; label: string; href: string }
export interface Clue { ref: string; says: string }
export interface Claim { about: 'who' | 'problem' | 'why'; claim: string; basis: string; holds: 'yes' | 'partly' | 'no' | 'unknown'; for: Clue[]; against: Clue[] }
export interface View { claims: Claim[]; call: Call; headline: string; why: string; cause: string; sure: 'high' | 'medium' | 'low'; wouldChange: string[]; missing: string[]; /** What the factory corrected, because the evidence did not carry it. */ corrected: string }
/** One way the product could go, with the screens of its main task. */
export interface Way { id: number; title: string; idea: string; who: string; keep: string[]; change: string[]; remove: string[]; risk: string; size: 'S' | 'M' | 'L'; refs: string[]; screens: { file: string; name: string; picture?: Picture }[] }
/** How far a persona got. Way 0 is the product as it is today. */
export interface Went { way: number; outcome: 'achieved' | 'partly' | 'gave up' | 'could not test'; actions: number; stuck: string; says: string }
export interface Trial { personaId: string; who: string; on: 'today' | 'drawn'; results: Went[]; prefers: number | null; why: string; skipped?: string; runId: number }
/** A small test with real people, because personas are played by an agent. */
export interface RealTest { question: string; who: string; people: number; days: number; show: string; ask: string[]; goOn: string; stop: string }
export interface Doubt { points: { title: string; text: string; refs: string[] }[]; weakest: string; result: 'stands' | 'shaken' | 'falls'; says: string; test: RealTest }
/** One part of the way there. Nothing is done about it before you say yes. */
export interface Stride { title: string; detail: string; done: string; effort: 'S' | 'M' | 'L'; say: 'yes' | 'no' | null; findingId: number | null }
export interface Course { id: number; way: number; title: string; idea: string; who: string; change: string[]; remove: string[]; at: number }
export interface Direction {
  id: number; projectId: string
  /** held: the weekly limit is reached, so it asks before it goes on. open: it waits for your choice. */
  status: 'working' | 'held' | 'stuck' | 'open' | 'chosen' | 'stopped'
  people: string[]; device: 'desktop' | 'mobile'; /** You want to see alternatives whatever the verdict. */ anyway: boolean; /** You said that this review may go past the weekly limit. */ past?: boolean; /** The version of the code it read, one for each repository. */ code?: { name: string; commit: string; at: number }[]
  sources: Source[]; /** Findings that nobody had checked, so they were left out. */ unproven: number
  view: View | null; task: string; ways: Way[]; trials: Trial[]; favourite: number | null; doubt: Doubt | null
  chosen: number | null; dropped: boolean; steps: Stride[] | null; /** How many findings moved up, and how many were set aside. */ moved: { serves: number; off: number } | null
  error: string | null; /** Why the newest screens have no realistic picture. */ plain?: string | null; createdAt: number; finishedAt: number | null
}

export type AgentId = 'claude' | 'codex'
/** The sign-in of an agent, as the agent itself reports it. The factory never sees the sign-in. */
export interface Account { state: 'ready' | 'signed-out' | 'missing' | 'unknown'; billing: 'subscription' | 'api' | null; plan: string | null }

export interface Settings {
  /** Who does the work. */
  agent: AgentId
  /** You accept that jobs are billed for every use, because the agent is signed in with an API key. */
  apiBilling: boolean
  /** Where your projects are. */
  folders: string[]
  /** A folder of notes the factory also writes its documents to. Empty: they stay in the factory. */
  knowledge: string
  /** Names, or beginnings of names, of repositories that are never written to that folder. */
  keepOut: string[]
  /** The first set-up is finished. */
  ready: boolean
  /** Which plans wait for your yes, by the size of the job. never: plans are written and nobody waits. off: no plans. */
  plans: 'S' | 'M' | 'L' | 'never' | 'off'
  /** The model and how hard it thinks. Empty: the usual of that agent. */
  model: string; effort: string
  /** Who builds, where that is somebody else. Empty: the same as for everything. */
  build: { agent: AgentId | ''; model: string; effort: string }
  concurrency: number; maxCostPerRun: number
  /** Scheduled jobs wait while the weekly allowance of your plan is used beyond this share. */
  weeklyUsageLimit: number
  schedulerOn: boolean
  /** The two days marketing comes round, by the clock of this computer. */
  days: Days
  /** Realistic pictures of drawn screens, and how finely they are made. */
  pictures: { on: boolean; detail: 'medium' | 'high' }
  /** Who votes on designs. */
  voters: Voter[]
  connections: Connection[]
  feeds: Feed[]
  /** When to tell you something, and where: this computer or one of the connections. */
  alerts: { asking: boolean; failed: boolean; vote: boolean; to: string }
}

/** A day of the week, 0 for Sunday, and an hour. */
export interface When { day: number; hour: number }
export interface Days { first: When; second: When }
export interface Again {
  shape: 'live' | 'brand' | 'soon' | 'blind' | 'fresh' | 'none'; status: 'active' | 'queued' | 'parked' | 'excluded'
  /** When you made it active. Days before that do not count. */
  since: number
  /** A round you started yourself. */
  asked?: { round: 'first' | 'second'; at: number }
}

export interface Usage { fiveHour: number | null; sevenDay: number | null; sevenDayResetsAt: number | null; at: number }
