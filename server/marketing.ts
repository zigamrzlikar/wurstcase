/** Every step of marketing and ads: where it stands on the tree, what it needs and what it returns. The tree, the list of steps and the jobs all read this. Used by the server and the page. */
import type { Hold, RunKind } from './types.ts'

export type MarketingKind = Extract<RunKind, `m-${string}`>
export type MarketingHold = Extract<Hold, 'ideas' | 'material' | 'pieces' | 'question'>
/** runs: does the whole job. prepares: leaves something for you to do by hand. you: you do it here. partial: does what can be done from this computer, and says what it could not. */
export type Mode = 'runs' | 'prepares' | 'you' | 'partial'
export const MODES: Record<Mode, string> = { runs: 'Runs by itself', prepares: 'Prepares, you do the rest', you: 'You do this', partial: 'Does a part of it' }

export interface MarketingStep {
  id: MarketingKind | MarketingHold; branch: string; label: string
  /** One line for lists. */
  hint: string
  does: string; needs: string[]; returns: string; mode: Mode
  /** What it cannot do, for a step that does a part. */
  limit?: string
  /** Days until it is worth doing again. */
  every?: number
}

export const BRANCHES = [
  { id: 'before', name: 'Before a product exists' }, { id: 'discovery', name: 'Discovery' }, { id: 'strategy', name: 'Strategy' }, { id: 'create', name: 'Create' },
  { id: 'check', name: 'Check' }, { id: 'publish', name: 'Approve and publish' }, { id: 'learn', name: 'Learn' },
] as const

export const MARKETING: MarketingStep[] = [
  { id: 'm-market', branch: 'before', label: 'Market research', mode: 'runs', hint: 'Ends in go, narrow, stop or not enough evidence',
    does: 'Looks at size, who wins, what people say, how full the market is and what a customer costs. The score and the verdict are calculated from those facts, and a second agent argues against it.', needs: ['A market to look at. Without one it compares several and you choose'], returns: 'A verdict with its score, the facts with sources, the case against, and five short documents' },

  { id: 'm-brief', branch: 'discovery', label: 'Brief and brand rules', mode: 'runs', every: 30, hint: 'What it is, what may be claimed, and how it sounds',
    does: 'Reads the project and writes down what the product does, which claims the code or documents prove, and the words to use and to avoid.', needs: ['The project\'s code', 'Your own rules, if you wrote any'], returns: 'A brief that every later step works from' },
  { id: 'm-words', branch: 'discovery', label: 'Real words', mode: 'runs', every: 30, hint: 'What people write in public comments and reviews',
    does: 'Reads public reviews and comments about similar products. A problem counts once two different people wrote about it, and each quote is compared with its source.', needs: ['A finished analysis'], returns: 'Problems with quotes, links and dates, and no names' },
  { id: 'm-people', branch: 'discovery', label: 'Questions for real users', mode: 'prepares', hint: 'Five questions, and you choose whom to ask',
    does: 'Writes five open questions that settle what the research could not, and says what kind of person could answer them.', needs: ['Real words or viewers'], returns: 'Five questions to ask by hand. It writes to nobody' },
  { id: 'm-viewers', branch: 'discovery', label: 'Viewers', mode: 'runs', hint: 'Who reads or watches a piece, each with a real problem',
    does: 'Describes three or four people who would see a piece: where they are, what stops them, what makes them leave, and what they doubt.', needs: ['Real words'], returns: 'Viewers that stay the same from run to run, so pieces can be compared' },
  { id: 'm-platforms', branch: 'discovery', label: 'Platform check', mode: 'runs', every: 30, hint: 'What each platform rewards now, with dated sources',
    does: 'Reads what each platform shows people, what it rewards and what it punishes. Each line says whether the platform, a study or a vendor said it.', needs: ['The viewers, if there are any'], returns: 'One sheet for each platform, with sources and dates' },
  { id: 'm-watch', branch: 'discovery', label: 'Competitor watch', mode: 'runs', every: 30, hint: 'What changed in prices, promises and launches',
    does: 'Opens the public pages of your competitors and compares them with the last time.', needs: ['Competitors'], returns: 'Only what changed, with links' },
  { id: 'm-ads', branch: 'discovery', label: 'Competitor ads analysis', mode: 'partial', every: 30, hint: 'Which ads rivals run, with what hook, promise and proof',
    does: 'Opens the public ad libraries of Meta, Google and LinkedIn for each competitor, records each ad, and compares them: angles that repeat, formats in use, and gaps you can truthfully fill.', needs: ['Competitors, with their addresses'], returns: 'One record for each ad, a comparison, and which libraries could not be read',
    limit: 'It never signs in and never solves a puzzle, so a library can come back as unreadable. The libraries show no results, so it reports none.' },
  { id: 'm-signals', branch: 'discovery', label: 'Signals', mode: 'partial', every: 7, hint: 'Posts that did far better than usual for their own account',
    does: 'Reads the recent posts of accounts your viewers follow and compares each post with the median of that account.', needs: ['Viewers or a finished analysis'], returns: 'Posts at three times their account\'s usual or more', limit: 'Many platforms hide view counts from people who are not signed in. Those accounts are listed as unreadable.' },
  { id: 'm-teardown', branch: 'discovery', label: 'Teardowns and patterns', mode: 'runs', every: 7, hint: 'Why a post worked, and which patterns repeat',
    does: 'Takes three to five strong posts apart. A mechanism that shows up in two or more becomes a pattern card.', needs: ['Signals'], returns: 'Teardowns, and patterns with their score and age' },
  { id: 'm-answers', branch: 'discovery', label: 'AI-answer check', mode: 'partial', every: 30, hint: 'Which products are named when buyers ask',
    does: 'Searches ten questions a buyer would ask and records who is named and which pages are cited.', needs: ['A finished analysis'], returns: 'Ten dated questions with the products and pages behind each answer', limit: 'It uses the agent\'s own web search. It cannot open other assistants, so their answers can differ.' },

  { id: 'm-strategy', branch: 'strategy', label: 'Strategy check', mode: 'prepares', hint: 'Where to focus, and what to leave out for now',
    does: 'Proposes who to talk to, on which platforms, with which message and at what pace. It counts once you agree.', needs: ['Brief', 'Viewers', 'Platform check'], returns: 'One proposal that waits for your yes' },
  { id: 'question', branch: 'strategy', label: 'Ask me something', mode: 'you', hint: 'One question from the workflow, and it waits for you',
    does: 'Asks you the question you set, waits, and keeps your answer with your notes, where every later step reads it.', needs: ['A question, set in the workflow'], returns: 'Your answer, with its day' },
  { id: 'm-own', branch: 'strategy', label: 'Your own step', mode: 'prepares', hint: 'Does what one sentence of yours says',
    does: 'Does what you wrote, from what the other steps found out. If the sentence can be read in two ways, it asks you first.', needs: ['A sentence that says what to do'], returns: 'A short text with its points, or a question to you' },
  { id: 'm-ideas', branch: 'strategy', label: 'Ideas', mode: 'runs', every: 7, hint: 'Ten one-liners, each with a viewer and a reason',
    does: 'Writes ideas from real problems, signals, patterns and competitor ads. Each names the one thing only this product can say.', needs: ['Viewers', 'Real words'], returns: 'Up to ten ideas for you to choose from' },
  { id: 'ideas', branch: 'strategy', label: 'Pick ideas', mode: 'you', hint: 'You choose what gets written',
    does: 'Shows the open ideas. Only the ones you pick go on. An idea you leave is offered once more and then dropped.', needs: ['Ideas'], returns: 'The picked ideas' },
  { id: 'm-formats', branch: 'strategy', label: 'Ad format selection', mode: 'runs', every: 30, hint: 'Which ad format fits, or no paid ads yet',
    does: 'Scores each format on goal, viewer, evidence, material at hand, effort and cost. Limits and rules are read from the platform\'s own help page during the run.', needs: ['A goal', 'Viewers', 'A budget, if you have one'], returns: 'At most three formats, one of them recommended, and why the others lost. "No paid ads yet" is a possible answer' },

  { id: 'material', branch: 'create', label: 'Your raw material', mode: 'you', every: 7, hint: 'A note from you that first-person pieces are written from',
    does: 'Asks you what happened this week. Pieces in the first person are only written from these notes.', needs: ['A few sentences from you'], returns: 'Dated notes that drafts may use' },
  { id: 'm-hooks', branch: 'create', label: 'Hook writing', mode: 'runs', hint: 'Openings of different kinds for each picked idea',
    does: 'Writes six to nine hooks of at least three kinds for each picked idea. A second agent, which sees only the hooks, picks the strongest three.', needs: ['A picked idea', 'Viewers'], returns: 'A library of hooks, with three chosen for the draft' },
  { id: 'm-drafts', branch: 'create', label: 'Drafts', mode: 'runs', every: 7, hint: 'Writes picked ideas, five at most',
    does: 'Writes one piece for each picked idea, with three openings that differ in kind. A claim without a source is listed as missing.', needs: ['A picked idea', 'A note from you, for first-person pieces'], returns: 'Pieces that wait to be checked and approved' },
  { id: 'm-adverts', branch: 'create', label: 'Ad versions', mode: 'prepares', hint: 'Three ads with an audience and a test budget',
    does: 'Writes three versions in the recommended format, and a proposal for a small test.', needs: ['A picked idea', 'Ad format selection'], returns: 'Three pieces, and a proposal with a budget that needs its own yes' },
  { id: 'm-visuals', branch: 'create', label: 'Visual brief', mode: 'prepares', hint: 'What to show, made from screens that exist',
    does: 'Describes the picture or video for each open piece: what is on it, which real screen it uses, and its size.', needs: ['Drafts'], returns: 'A brief with each piece. It makes no pictures' },
  { id: 'm-reuse', branch: 'create', label: 'Reuse a piece', mode: 'runs', hint: 'Turns a posted piece into one for another platform',
    does: 'Rewrites posted pieces for other platforms. Every new piece needs its own yes.', needs: ['A posted piece', 'Platform check'], returns: 'New pieces' },

  { id: 'm-facts', branch: 'check', label: 'Fact check', mode: 'runs', hint: 'Opens the source of every claim, price and date',
    does: 'A separate agent sees only the finished piece and its sources, and opens each link the same day.', needs: ['Drafts'], returns: 'True, wrong or not checked for each claim' },
  { id: 'm-reading', branch: 'check', label: 'Viewer reading', mode: 'runs', hint: 'Would this viewer stop, stay, believe and act?',
    does: 'A separate agent reads the finished piece as the viewer it is for, and says where they leave. Two rounds at most for each piece.', needs: ['Drafts', 'Viewers'], returns: 'Four answers and up to five findings for each piece' },
  { id: 'm-doubt', branch: 'check', label: 'Second look', mode: 'runs', hint: 'Tries to prove the reading wrong',
    does: 'Another agent, with only the piece, the viewer and the product facts, tries to disprove each finding. What falls is dropped. The writer repairs what stands.', needs: ['Viewer reading'], returns: 'The findings that stood, and a repaired version' },
  { id: 'm-landing', branch: 'check', label: 'Landing page check', mode: 'runs', hint: 'Does the page keep the promise, and count who comes?',
    does: 'Opens the page behind the link of every approved piece and every open ad. It checks that the page loads, keeps the tag of the link and counts visits. A separate agent compares what it promises with the piece.', needs: ['The public address of the product', 'An approved piece or an ad'], returns: 'What the page does with a visitor. An ad cannot be prepared before this passed' },
  { id: 'm-policy', branch: 'check', label: 'Ad policy check', mode: 'partial', hint: 'What the platform forbids, from its own rules',
    does: 'Opens the public ad rules of the platform of each open ad on the same day, and lists what the ad may break, with the rule and its page.', needs: ['Ad versions'], returns: 'Possible problems with each ad, and the pages that were read', limit: 'The platform decides in the end. It checks the text and the visual brief, not the finished picture.' },
  { id: 'm-voice', branch: 'check', label: 'Voice check', mode: 'runs', hint: 'Lines that do not sound like you',
    does: 'Compares the piece with your brand rules and your own notes.', needs: ['Drafts', 'Brief or notes from you'], returns: 'Lines that sound wrong, and why' },

  { id: 'pieces', branch: 'publish', label: 'Approve each piece', mode: 'you', hint: 'Yes, change with a note, or drop',
    does: 'Shows every finished piece. Your yes counts for exactly the version you read. Any later edit clears it.', needs: ['Drafts'], returns: 'An answer for each piece' },
  { id: 'm-publish', branch: 'publish', label: 'Publish', mode: 'prepares', hint: 'The final text and its link, for you to post by hand',
    does: 'Puts together the approved text and a tagged link. You post it yourself and paste the address here. Uses no agent.', needs: ['Your yes for that version', 'The public address of the product'], returns: 'Text and link to copy, and a record of where it was posted' },

  { id: 'm-results', branch: 'learn', label: 'Results', mode: 'partial', every: 7, hint: 'Each piece against your own median',
    does: 'Ranks posted pieces by accounts started, then by saves and sends, and never by views alone. Retires a pattern that failed twice.', needs: ['Numbers you typed in for posted pieces'], returns: 'A ranking, winners, results for each kind of hook, and what a real result says about a viewer', limit: 'You type the numbers in, or paste an export for ads. It is not connected to any account.' },
  { id: 'm-promote', branch: 'learn', label: 'Promote a winner', mode: 'prepares', hint: 'Three variations of a post at three times your median',
    does: 'Finds a posted piece at three times your own median or more, writes three variations, and proposes a small budget.', needs: ['Results from five or more posts'], returns: 'Three pieces, and a proposal that needs its own yes' },
  { id: 'm-tests', branch: 'learn', label: 'Message and creator tests', mode: 'prepares', hint: 'Test plans with a budget and a rule for stopping',
    does: 'Plans a test of two openings, and a list of small creators with a message for each. You send and launch.', needs: ['Drafts or hooks', 'Viewers'], returns: 'Two proposals that wait for your yes' },
  { id: 'm-moments', branch: 'learn', label: 'Share moments', mode: 'prepares', every: 30, hint: 'Changes to the product that give people a reason to share',
    does: 'Reads the project and suggests three changes that would make somebody show it to others.', needs: ['The project\'s code'], returns: 'Three proposals. The ones you accept become findings' },
  { id: 'm-replies', branch: 'learn', label: 'Read the replies', mode: 'prepares', hint: 'Draft answers to replies you paste in',
    does: 'Sorts the replies you paste and drafts an answer to each one that needs it. It sends nothing.', needs: ['Replies you pasted'], returns: 'Drafts to send by hand, and what people asked for' },
]
export const stepOf = (id: string | undefined) => MARKETING.find(s => s.id === id)
export const isMarketing = (kind: string | undefined): kind is MarketingKind => !!kind?.startsWith('m-')
export const MARKETING_KINDS = MARKETING.map(s => s.id).filter(isMarketing)
export const MARKETING_HOLDS = ['ideas', 'material', 'pieces', 'question'] as const satisfies readonly MarketingHold[]
export const isMarketingHold = (h: string | undefined): h is MarketingHold => (MARKETING_HOLDS as readonly string[]).includes(h ?? '')

/** How a hook can open. */
export const HOOKS = { problem: 'The problem, in their words', proof: 'A real screen or number', objection: 'An honest objection', question: 'A direct question', contrast: 'A contrast', how: 'How it works' } as const
export type HookType = keyof typeof HOOKS
/** How sure something is, from the strongest to the weakest. */
export const PROOFS = { harm: 'It harms somebody', result: 'A real result', people: 'People said it', fault: 'Proven fault', outlier: 'Far above usual', viewer: 'Viewer reading', guess: 'Guess' } as const
export type ProofLabel = keyof typeof PROOFS
/** Where a piece or an idea stands. The only list of states there is: files, pages and exports all use it, and it is worked out from what is recorded. */
export const PIECE_STATES = { drafted: 'Drafted', read: 'Read by a viewer', waiting: 'Waits for your answer', changes: 'Change asked for', approved: 'Approved', handed: 'Handed over', published: 'Published', dropped: 'Dropped', returned: 'Back to the ideas' } as const
export type PieceState = keyof typeof PIECE_STATES
export const IDEA_STATES = { offered: 'Offered', picked: 'Picked', drafted: 'Drafted', again: 'Offered twice', dropped: 'Dropped', returned: 'Came back' } as const
export type IdeaState = keyof typeof IDEA_STATES
/** What a viewer does with a piece, from their four answers. */
export const OUTCOMES = { passes: 'Scrolls past', leaves: 'Leaves', reads: 'Reads but does not act', might: 'Might act', would: 'Would act' } as const
export type Outcome = keyof typeof OUTCOMES
export const FITS = { good: 'Fits well', some: 'Fits partly', poor: 'Does not fit', open: 'Still to be researched' } as const
/** Paid formats that are compared with each other. */
export const FORMATS = { search: 'Search text ad', image: 'Single image', carousel: 'Carousel', video: 'Short video', boost: 'Promote an existing post' } as const
export const PLATFORMS = ['LinkedIn', 'TikTok', 'Instagram', 'YouTube', 'Google', 'Substack', 'Pinterest', 'Reddit', 'Hacker News', 'Product Hunt', 'X', 'Threads', 'Facebook', 'Bluesky', 'Podcasts', 'Newsletters', 'App stores']
/** Everything a platform check can look at. What nobody looked at yet is shown as still to be researched. */
export const PROFILES = [...PLATFORMS, 'Paid ads']

type Id = MarketingStep['id']
/** Which steps read what a step found. The first one is the way on. */
export const LEADS: Partial<Record<Id, Id[]>> = {
  'm-market': ['m-brief'], 'm-brief': ['m-signals', 'm-watch', 'm-words'], 'm-words': ['m-viewers', 'm-people'], 'm-people': ['material'], 'm-viewers': ['m-platforms', 'm-strategy'], 'm-platforms': ['m-strategy'], 'm-watch': ['m-ads', 'm-platforms'], 'm-ads': ['m-formats', 'm-ideas'],
  'm-signals': ['m-teardown'], 'm-teardown': ['m-ideas', 'm-strategy'], 'm-answers': ['m-ideas'], 'm-strategy': ['m-ideas'], question: ['m-ideas'], 'm-own': ['material'], 'm-ideas': ['ideas'], ideas: ['m-hooks', 'm-formats', 'm-drafts'], 'm-formats': ['m-adverts'], material: ['m-drafts'], 'm-hooks': ['m-drafts', 'm-tests'],
  'm-drafts': ['m-facts', 'm-reading', 'm-visuals'], 'm-adverts': ['m-policy', 'm-landing'], 'm-visuals': ['pieces'], 'm-reuse': ['m-facts'], 'm-facts': ['m-reading'], 'm-reading': ['m-doubt'], 'm-doubt': ['m-voice', 'pieces'], 'm-voice': ['pieces'], 'm-policy': ['pieces'], pieces: ['m-publish', 'm-landing'], 'm-landing': ['m-publish'], 'm-publish': ['m-results'],
  'm-results': ['m-promote', 'm-moments', 'm-reuse'], 'm-promote': ['m-policy'], 'm-tests': ['m-results'], 'm-replies': ['m-words'],
}
/** Where something goes back, and what goes with it. */
export const BACK: { from: Id; to: Id; what: string }[] = [
  { from: 'm-doubt', to: 'm-drafts', what: 'Faults that stood, twice at most' }, { from: 'pieces', to: 'm-drafts', what: 'The change you asked for' }, { from: 'pieces', to: 'ideas', what: 'A piece without an answer for two weeks' },
  { from: 'm-results', to: 'm-strategy', what: 'What your results taught' }, { from: 'm-results', to: 'm-viewers', what: 'Corrections of a viewer' }, { from: 'm-signals', to: 'm-signals', what: 'A new list of accounts after two weeks without a signal' },
]
export const NODE_STATES = { done: 'Done', going: 'Under way', yours: 'Waiting for you', none: 'Not started', failed: 'Did not finish' } as const
export type NodeState = keyof typeof NODE_STATES
