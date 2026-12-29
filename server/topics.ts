/** Which part of a product a finding is about, read from its own words. Nothing is asked of an agent, so new findings are sorted the moment they arrive. Used by the server and the page. */
import type { Finding } from './types.ts'

export interface Topic { id: string; name: string; /** What its findings talk about. */ words: RegExp }
export interface Area { id: string; name: string; /** Named after things that show up everywhere in some product, such as tasks. They count for less than what is wrong with them. */ things?: boolean; topics: Topic[] }

const words = (s: string) => new RegExp(`\\b(?:${s})\\b`, 'gi')

/** The branches of the tree. Where two topics fit equally well, the earlier one wins. */
export const AREAS: Area[] = [
  { id: 'core', name: 'Auth and core behaviour', topics: [
    { id: 'login', name: 'Login and sign-up', words: words('log ?in|logged|log(?:ging)? out|sign(?:ed)?[- ]?(?:in|out|up)s?|signs? (?:in|out|up)|password|auth\\w*|verification links?|recovery email|email confirmation|confirms? an email|verified email|waitlist') },
    { id: 'accounts', name: 'Accounts, teams and invites', words: words('accounts?|profile|teammates?|team seats|editor seats|seats|roles?|owner|admins?|staff|invit\\w+|workspaces?|join(?:s|ing)?|permission to edit') },
    { id: 'saving', name: 'Saving and lost work', words: words('sav(?:e|es|ed|ing)|unsaved|autosave|los(?:e|es|t|ing)|overwrit\\w+|stored|storage|localstorage|undo|backups?|restore|sync|reload\\w*|refresh\\w*|persist\\w*|duplicates?|delet\\w+|start over|reset') },
    { id: 'broken', name: 'Things that do nothing or fail', words: words('404|crash\\w*|fails?|failed|failure|errors?|broken|does nothing|do nothing|not work(?:ing)?|stuck|stall\\w*|retry|try again|disabled|empty screen|load(?:s)? its data|dead|feedback when|open something|endless loop|unlock the') },
    { id: 'rules', name: 'Wrong results and rules', words: words('wrong|correct|count(?:s|er|ed|ing)?|totals?|match(?:es)?|order|dates?|deadlines?|calculat\\w+|hardcoded|fake|made-up|invented|contradict\\w*|real (?:data|events|limits|numbers?|balance)|zero values|recognise') },
    { id: 'forms', name: 'Forms and input', words: words('forms?|fields?|typ(?:e|ed|ing)|commas?|spaces|input|submit\\w*|upload\\w*|pre-?fill\\w*|required|optional|drop-?down|pick(?:er)?|choose|keyboard|enter is pressed|(?:setup|typed) questions?|setup (?:steps?|window|progress|result)|wizard|too long') },
  ] },
  { id: 'money', name: 'Plans and payments', topics: [
    { id: 'pricing', name: 'Plans and prices', words: words('pric(?:e|es|ing)|plans? (?:cards?|buttons?|table|comparisons?|limits)|plan comparison|(?:free|paid|lower|top|starter|pro|network|plus) plans?|per-plan|free tier|free (?:limits|trials?)|trials?|tiers?|bronze|silver|gold|diamond|upgrad\\w+|downgrad\\w+|usage panel|allowance|costs?') },
    { id: 'billing', name: 'Checkout and billing', words: words('checkout|billing|bill(?:ed)?|stripe|invoices?|subscriptions?|refunds?|payments?|cards? in the app|real card|payment methods|renewal|charg(?:e|ed|es)|currency|overage|cancel (?:their|your) plan') },
    { id: 'usage', name: 'Credits and spending limits', words: words('credits run|ai credits|sparks?|tokens?|usage limits?|spending limit|daily (?:ai )?limit|ai limits?|estimated cost|spend|costs page|photo keys?') },
    { id: 'deals', name: 'Deals, fees and payouts', words: words('fees?|owed|payout\\w*|pay creators|commission|compensation|counteroffer|the (?:last |accepted )?offer|which offer|an offer|agreed|agreements?|terms|budget|earn(?:s|ed|ings)?|income|deliver(?:y|able|ables)|savings|transfer|dollars|cents|minor units|sale') },
  ] },
  { id: 'trust', name: 'Safety, privacy and law', topics: [
    { id: 'security', name: 'Security', words: words('security|secure|api keys?|gemini key|(?:live|real) keys?|\\.env|escape|protect\\w*|locking (?:everyone|out)|lock down|private storage|proxy|public access|new token|expose\\w*|leak\\w*|owner role|public file links|block reserved') },
    { id: 'privacy', name: 'Privacy and data', words: words('privacy|private|gdpr|personal data|consent|cookie|data (?:removal|stays|export)|account deletion|deletes? (?:their|your) account|posthog click|train(?:ing)? (?:on|opt)|train on|health details|hide the brand|fee ceiling|customer quotes|erases?|shared browser') },
    { id: 'people', name: 'Safety of people', words: words('crisis|self-harm|under-18|minors?|date of birth|adult|sexual|report (?:a|form|options)|after a report|block someone|abuse|danger\\w*|safety') },
    { id: 'legal', name: 'Rights and legal pages', words: words('legal|terms (?:and|page)|company (?:details|name)|operator|licen[cs]e|rights|copyright|permissions?|usage terms|commercial use|expires?|expiry|remix rules|who owns|music|false claims|testimonials|name the company|clear the \\w+ name') },
  ] },
  { id: 'ai', name: 'Chat and AI', topics: [
    { id: 'chat', name: 'Chat and replies', words: words('chats?|repl(?:y|ies)|messages?|conversations?|companions?|characters?|typing or waiting|roleplay|scene|mood|gifts?|boosts?|relationship|texts first|write first|voice (?:messages?|notes)|helpers?|new outfit') },
    { id: 'memory', name: 'Memory', words: words('memor(?:y|ies)|remember\\w*|backstory|vector') },
    { id: 'made', name: 'What the AI makes', words: words('generat\\w+|image|photos?|pictures|prompts?|ai (?:jobs?|buttons|suggestion)|language model|models?|coach|scripts?|storyboard|idea studio|ideas?|voice-matching|rewriting|analysis|analyse|classif\\w+|translat\\w+|research\\w*|shots?|scan|assessment') },
  ] },
  { id: 'work', name: 'Main features', things: true, topics: [
    { id: 'tasks', name: 'Lists, tasks and planning', words: words('tasks?|check ?lists?|to do|today|weeks?|chapters?|routines?|habits?|timer|focus|hospital bag|items?|tick(?:s|ed|able)?|outcomes?|review summary|weekly review|week ticket|pods?|groups|shelf|(?:shelf|owned|routine|usable) products?|ingredients?|fragrance|birth|(?:total|parental) leave|paperwork|build list|inbox|cases?|triage') },
    { id: 'calendar', name: 'Calendar and reminders', words: words('calendars?|reminders?|notifications?|push|alerts?|digest|schedul\\w+|brief built|slots?|deadline reminders|bell|days off|check-ins?|before (?:a|and after)') },
    { id: 'campaigns', name: 'Campaigns and content', words: words('campaigns?|creators?|brands?|drafts?|brief|review card|revisions?|edits?|works?|videos?|studio|remix(?:es)?|feed|quests?|family tree|credit|distribution|scout|lens|versions?') },
    { id: 'hiring', name: 'Jobs and candidates', words: words('jobs?|candidates?|applicants?|applications?|applies|cvs?|hiring|recruiter|pipeline|reviewers|listings|stage moves|motivation|workflow (?:steps?|rejections|for broken)|saved workflow') },
    { id: 'connect', name: 'Connections, import and export', words: words('import\\w*|export\\w*|csv|pdf|connect(?:ed|ion|ions|ing)?|integrations?|slack|jira|linear|zendesk|mcp|discord|google|outlook|github|mastodon|sources?|store (?:link|orders|reviews|imports?|reading)|webhook|claude code|agents take|shar(?:e|ed|ing) (?:link|one|image)|share') },
    { id: 'numbers', name: 'Results and analytics', words: words('analytics|results?|reports?|metrics?|stats|score|tiles|dashboard|attribution|tracking (?:links?|page)|page views|numbers|chart|evidence|compare (?:your|complaint)') },
  ] },
  { id: 'look', name: 'Look and layout', topics: [
    { id: 'phone', name: 'On a phone', words: words('phones?|mobile|small screens?|phone-friendly|narrow|tap(?:ped)?|swipe|slides scroll') },
    { id: 'layout', name: 'Layout and cut-off content', words: words('layout|clipped|cut(?:ting)?[- ]off|cover(?:s|ed|ing)?|overlap\\w*|stretched|align\\w*|line up|fit|column|rows?|scroll\\w*|collapse|fold|compact|shorten|smaller|bigger|enlarge|space|sidebars?|header|cards?|banner|centre|crowded|shrink|readable|full (?:project )?(?:descriptions|slot names)|printing over|touch each') },
    { id: 'style', name: 'Colour, type and style', words: words('colou?rs?|contrast|gradient|grey|dark(?:en)?|fonts?|typeface|icons?|style|styling|outline|shadow|stripe|visual|look (?:through|into|clickable)|avatars?|landing page(?:\'s)? look|accent|focus ring|heading style|badges?|logo|photo on the first|screenshot') },
    { id: 'nav', name: 'Finding your way', words: words('navigation|nav|menus?|tabs?|links? home|own (?:page )?titles?|own (?:title|page)|go to|land(?:s)? on|filters?|search\\w*|back returns|shortcuts?|switch(?:er)?|find(?:able)?|one place|screen reader|heading') },
  ] },
  { id: 'words', name: 'Words and first steps', topics: [
    { id: 'start', name: 'First steps', words: words('first (?:visit|visitors?|time|screen|import|steps?|hour|list|message)|new (?:users?|visitors?|creators?|starters?)|newcomers?|onboard\\w*|before (?:signing up|signup|sign-in)|empty (?:states?|page|chat|scripting)|demo|sample|example|next steps?|what to do next|beginner|starting point|start new') },
    { id: 'explain', name: 'Missing explanations', words: words('explain\\w*|say (?:what|how|that|why|which|when|in|on|so|up|plainly|whether|who|no|where)|state (?:what|that|plainly|the|auto)|show (?:why|what|who|how|which|when|where)|tell|warn\\w*|clarify|describe|label(?:s|led)?|mark (?:which|what|unavailable|essentials)|introduce|name (?:the|only)') },
    { id: 'wording', name: 'Wording', words: words('wording|words?|text|copy|jargon|rewrit\\w+|plain|language(?! model| switch)|english|terms? used|headline|titles?|names?|rename|tone|call(?:ed)?|sentence|acronyms|teasers|coming soon|remove the .* line|replace \\w+ with|promis\\w+|claims?|spelling') },
  ] },
  { id: 'reach', name: 'Launch and visitors', topics: [
    { id: 'landing', name: 'Landing page', words: words('landing(?: page| hero)?|home ?page|hero|public (?:pages?|pricing|site)|website|visitors?|faq|comparison|scorecard|showcase|about text') },
    { id: 'launch', name: 'Launch steps', words: words('launch|beta|testers?|invite (?:the first|a first|people|founders|current|10)|app store|testflight|go wider|post (?:once|where)|linkedin|deploy|domain|walk|watch|onboard|stay or stop|founders|people leave|hosting|staging|submit to|production') },
    { id: 'seo', name: 'Search and sharing', words: words('seo|canonical|metadata|share (?:image|metadata)|google jobs|link previews?|page title and') },
  ] },
  { id: 'code', name: 'Under the hood', topics: [
    { id: 'speed', name: 'Speed', words: words('speed|slow\\w*|fast(?:er)?|quickly|performance|load(?:ing)? (?:only|closed|collapsed|draft|every|recent)|re-reading|without (?:re)?loading|downloads|in parts|paginate|page the list|once per') },
    { id: 'tests', name: 'Tests and releases', words: words('ci|tests?|browser tests|end-to-end|commit|docker|push it to|build on every|lint|remote|self-host|runtime dependency|workers|environment|env example') },
    { id: 'tidy', name: 'Code upkeep', words: words('readme|split .* files|split|refactor\\w*|modules|unused|old .* (?:api|repo|code)|archive|dependency|packages|gitignore|backend|database|listener|setup docs|demo scheme|source code|api route') },
  ] },
]
/** What no branch has words for. */
export const OTHER: Area = { id: 'other', name: 'Everything else', topics: [{ id: 'mixed', name: 'Not sorted', words: /(?!)/g }] }
export const TREE = [...AREAS, OTHER]

export interface Place { area: Area; topic: Topic }
const PLACES: Place[] = AREAS.flatMap(area => area.topics.map(topic => ({ area, topic }))), NONE: Place = { area: OTHER, topic: OTHER.topics[0] }

/** How many different things of a topic a text mentions. A phrase says more than a single word, apart from the ways to begin a request. */
const hits = (text: string, t: Topic) => [...new Set((text.match(t.words) ?? []).map(w => w.toLowerCase()))].reduce((n, w) => n + (w.includes(' ') && t.id !== 'explain' ? 2 : 1), 0)

/** The title says what a finding is about. The detail only settles what the title leaves open. */
export function placeOf(f: Pick<Finding, 'title' | 'detail' | 'kind'>): Place {
  let best = NONE, most = 0
  for (const p of PLACES) {
    const n = hits(f.title, p.topic), title = !n ? 0 : p.area.things ? 3 + (n - 1) / 2 : n * 4
    const score = title + Math.min(3, hits(f.detail, p.topic)) / 2 + (f.kind === 'launch' && p.topic.id === 'launch' ? 6 : 0)
    if (score > most) { best = p; most = score }
  }
  return best
}
