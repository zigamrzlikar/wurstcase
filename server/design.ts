/** Two looks at the interface: how it looks, and whether it gives the experience this kind of product needs. */
import { join } from 'node:path'
import { DATA_DIR, program } from './config.ts'
import { runAgent } from './agents/index.ts'
import { runs } from './db.ts'
import { sitesIn } from './fields.ts'
import { browserFor, emptyDir, FINDING, ground, known, list, loginText, need, obj, oneOf, openProduct, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import type { Brief } from './types.ts'
import { mapEach } from './each.ts'

const DAY = 86_400_000
export const AREAS = ['Hierarchy', 'Type', 'Colour', 'Layout and spacing', 'Pictures and icons', 'Consistency', 'Character'] as const

/** Signs of an interface nobody designed. One of them proves nothing; several together, unrelated to the product, do. */
export const SIGNS = `- a purple, indigo or blue-to-pink gradient as the main idea, gradient text in a headline, glowing blobs behind it
- a small pill badge above a centred headline, with two buttons under it
- three or six equal cards, each an icon in a tinted rounded square, a short title and two lines of text
- emoji or sparkles as icons, or one icon set used everywhere without meaning
- an untouched component kit: default font, default greys, the same radius, border and shadow on everything
- cards inside cards, a coloured stripe on the left of a card, a border around every group
- glass effects, dark mode with neon, or motion on everything, without a reason in the product
- headlines that fit any product ("Supercharge your workflow"), invented numbers, logos or quotes
- a dashboard of four number tiles and a chart that answer no question the user has`

const briefSchema = (from: string[]) => obj({
  productType: { type: 'string', description: 'What kind of product this is, as a designer would name it' },
  moment: { type: 'string', description: 'When, where and in what state of mind people use it, 1 to 3 sentences' },
  experience: { type: 'string', description: 'The experience it has to give, in one sentence' },
  needs: { ...list(obj({ need: { type: 'string', description: 'What the user needs, as something you can check in the product' }, why: str, seenIn: { type: 'string', description: 'A product or page that does this well, with its URL' } }), 8), minItems: 5 },
  look: { type: 'string', description: 'What kind of look fits these people and this moment, and which look everybody else in the category uses' },
  references: list(obj({ name: str, url: str, from: oneOf(...from), lesson: { type: 'string', description: 'What exactly to learn from it for this product' }, picture: { type: 'string', description: 'The file name, such as ref-3.jpg, only if you saw it there' } }, ['picture']), 8),
})

/** What this kind of product needs, from real examples. It is never told the product's name, and both reviews share it for a month. */
async function brief(c: Ctx, a: any): Promise<{ brief: Brief; cost: number }> {
  const places = setting<string[]>(c, 'sources'), sites = sitesIn(setting<string>(c, 'sites')), keep = setting<number>(c, 'keepDays'), on = (p: string) => places.includes(p)
  // Research from other places than the ones chosen now does not count.
  const from = places.length === 4 && !sites.length ? undefined : [...places, ...sites].join(' ')
  const old = (await mapEach((['ux', 'visual'] as const), async k => (await runs.latest(c.project.id, k, { status: 'done' }))?.output?.brief as Brief | undefined)).filter(b => b && b.category === a.category && b.from === from && Date.now() - b.at < keep * DAY).sort((x, y) => y!.at - x!.at)[0]
  if (old) { c.log('step', 'Using the design research from the last review'); return { brief: old, cost: 0 } }
  c.log('step', 'Finding out what this kind of product needs')
  const { output, cost } = await runAgent<any>({
    cwd: emptyDir(), signal: c.signal, onEvent: c.log, tools: on('Web') ? ['WebSearch', 'WebFetch'] : ['WebSearch'],
    ...((on('Mobbin') || sites.length) && { mcp: { name: 'references', command: process.execPath, args: [program('references-mcp')], env: { FACTORY_SHOTS: join(DATA_DIR, 'shots', String(c.run.id)), FACTORY_SITES: [...(on('Mobbin') ? ['https://mobbin.com'] : []), ...sites].join(' ') } } }),
    system: `You are a design director doing research before you judge anything. You know that a tool used all day, a page read once and an app opened in a hurry need different things.\n${VOICE}`,
    schema: briefSchema([...places, ...(sites.length ? ['Your sites'] : []), ...(on('Web') ? [] : ['Web'])]),
    prompt: `Work out what experience this kind of product has to give, and collect the references to judge it against.

This product is private. Do not put its name or internal details in searches or addresses. Search by category instead.

Category: ${a.category}
What it does: ${a.oneLiner}
Audience: ${a.audience.join('; ')}

1. Decide what kind of product it is and what its users need from it: speed, trust, calm, guidance, delight, density, focus. Start from the people and the moment, not from features.
2. ${[sites.length && `The founder chose these sites to learn from. Open each with the browser first, look at the pictures, and give at least one reference from each that opens, marked "Your sites": ${sites.join(', ')}`, on('Mobbin') && 'Look at real screens. Mobbin shows shipped products: open its pages with the browser and look at the pictures. Choose the screens this product would also have.'].filter(Boolean).join('\n   ') || 'Work from what you find by searching.'}
3. ${on('Dribbble') || on('X') ? `Search the web for ${[on('Dribbble') && 'Dribbble shots (site:dribbble.com)', on('X') && 'designers on X (site:x.com)'].filter(Boolean).join(' and for ')} about this kind of product. ${on('Dribbble') && on('X') ? 'Neither site' : 'That site'} can${on('Dribbble') && on('X') ? '' : 'not'} be opened from here, so use only what the search results say, and never describe a picture you did not see.${on('Dribbble') ? ' Dribbble shows concepts, not shipped products: take look and mood from it, not flows.' : ''}` : 'Leave Dribbble and X out.'}${on('Web') ? '' : ' Take references only from the places named here.'}
4. Write down needs somebody could check in the product, and one precise lesson for each reference. Prefer references that differ from each other over six of the same.

Stop after about 20 lookups.`,
  })
  return { brief: { ...output, ...(from && { from }), category: a.category, runId: c.run.id, at: Date.now() }, cost }
}

const SHOT = { type: 'string', description: 'The screenshot file that shows it, such as 3.jpg' }
const designFindings = (most: number) => ({ ...list({ ...FINDING, properties: { ...FINDING.properties, suggestion: { type: 'string', description: 'The change, precise enough to build without a designer: what goes where, sizes, type, colour, words. Name the reference it learns from.' } } }, most), description: 'The changes that matter most, best first. Each evidence names the page and the screenshot file.' })

const REVIEW = {
  visual: {
    source: 'Visual design',
    role: 'You are a demanding visual designer reviewing somebody else\'s product. You have seen thousands of interfaces, including the ones a machine makes when nobody decides anything.',
    schema: (most: number) => obj({
      verdict: oneOf('distinctive', 'solid', 'generic', 'weak'), headline: { type: 'string', description: 'Your judgement in one sentence' },
      madeByAi: obj({ level: oneOf('no signs', 'some signs', 'obvious'), why: { type: 'string', description: 'One or two sentences' }, signs: list(obj({ sign: str, where: str, screenshot: SHOT }), 8) }),
      scores: { ...list(obj({ area: oneOf(...AREAS), score: { type: 'integer', minimum: 1, maximum: 5 }, why: { type: 'string', description: 'One sentence about something you can point at' } }), AREAS.length), minItems: AREAS.length },
      direction: { type: 'string', description: 'The look to go for, from what this product is about: type, colour, layout, pictures, and the one memorable idea. 3 to 6 sentences, no adjectives without a decision behind them' },
      keep: list(str, 4), screens: list(obj({ page: str, screenshot: SHOT, note: { type: 'string', description: 'The main thing to see here' } }), 10),
      findings: designFindings(most),
    }),
    task: `Judge how it looks. Work like this:
1. See the first page, then the 4 to 6 screens people spend most time on, each at desktop and at phone size. Judge from the screenshots, not from the page tree.
2. Ask of each screen: where does the eye go first, and is that the right place? Could this screen belong to any other product if you changed the logo?
3. Look for signs that nobody designed it:
${SIGNS}
   A sign counts only if it has no reason in this product. One or two prove nothing, so say "some signs". Say "obvious" only when several together make the whole page. Well-made and conventional is "solid", not "generic".
4. Score each area from 1 to 5. 3 is what a competent team ships. Give 5 only for work you would show others, and do not cluster everything at 3. The verdict has to agree: "distinctive" and "solid" need an average of 3 or more, "generic" is competent but could be anybody's, "weak" is below what a competent team ships.
5. Give a direction that comes from this product's own subject and people. Do not swap one fashion for another.`,
  },
  ux: {
    source: 'UX review',
    role: 'You are a senior product designer who reviews products by using them. You judge them against what their users need, not against general rules.',
    schema: (most: number) => obj({
      verdict: oneOf('fits', 'partly fits', 'does not fit'), headline: { type: 'string', description: 'Your judgement in one sentence' },
      needs: list(obj({ need: { type: 'string', description: 'Copied exactly from the brief' }, result: oneOf('met', 'partly', 'missing', 'could not tell'), saw: { type: 'string', description: 'What the product does, and where' }, screenshot: SHOT }, ['screenshot']), 8),
      steps: { ...list(obj({ did: str, saw: str, friction: oneOf('none', 'some', 'a lot'), screenshot: SHOT }, ['screenshot']), 15), description: 'The main task from the first page to a result, step by step' },
      shorter: { type: 'string', description: 'How the main task should go instead, step by step, in a few sentences' },
      keep: list(str, 4), findings: designFindings(most),
    }),
    task: `Judge the experience. Work like this:
1. Do the main task from the first page to a real result, with a screenshot at every step. Count what is asked of the user before they get anything back.
2. Do the start again at phone size.
3. Look at the moments that are usually forgotten: empty, loading, error, after success, coming back the next day, and changing your mind.
4. Judge every need in the brief by what you saw. "Missing" needs a look in the other places it could be.
5. Describe the shorter way. Remove steps before you add explanations.`,
  },
} as const

const review = (kind: 'visual' | 'ux') => async (c: Ctx): Promise<StageResult> => {
  const a = await need(c.project, 'analyse', 'The analysis'), r = REVIEW[kind]
  if (a.surface !== 'web' && !c.project.config.url) return { output: { verdict: null, headline: 'There is no web page to look at' }, cost: 0 }
  // The research comes first, so the product does not have to run while it is done.
  const { brief: b, cost: spent } = await brief(c, a)
  const open = await openProduct(c, c.run.params.tier, 'Reviewer'), devices = setting<string>(c, 'devices')
  if (!open) return { output: { verdict: null, headline: 'There is no web page to look at. Add its address or its start command in the project settings.', brief: b }, cost: spent }
  const { visit, account, hide } = open
  try {
    c.log('step', `Opening ${visit.url}`)
    const mcp = browserFor(c, open, devices === 'phone' ? 'mobile' : 'desktop')!
    const { output, cost } = await runAgent<any>({
      cwd: emptyDir(), signal: c.signal, onEvent: (type, text) => c.log(type, hide(text)), tools: [], mcp: { ...mcp, env: { ...mcp.env, ...(devices === 'both' && { FACTORY_RESIZE: '1' }) } }, schema: r.schema(setting(c, 'most')),
      system: `${r.role}\n${VOICE}\nBe honest rather than kind, and specific rather than long. Every judgement points at something visible in a screenshot you took.`,
      prompt: `Review "${c.project.name}": ${a.oneLiner}
Audience: ${a.audience.join('; ')}
${account ? `\n${loginText(open)}See the public pages first, then sign in and review the product itself. Never write the password in your report.\n` : ''}
The brief, from research into this kind of product. Its references are to learn from, not to copy:
${JSON.stringify({ productType: b.productType, moment: b.moment, experience: b.experience, needs: b.needs, look: b.look, references: b.references })}

${r.task}

${devices === 'both' ? 'Use the size tool to change between desktop and phone.' : `The founder wants only ${devices === 'phone' ? 'phone' : 'desktop'} size reviewed, so leave out what the steps say about the other one.`} Stop after about 40 actions.
${ground(c, open)}

${await known(c.project)}`,
    })
    const { findings: found, ...rest } = JSON.parse(hide(JSON.stringify(output)))
    if (kind === 'visual') rest.verdict = agreed(rest)
    return { output: { ...rest, account, brief: b }, cost: spent + cost, findings: found.map((f: any) => ({ ...f, source: r.source })) }
  } finally { visit.stop() }
}
export const visual = review('visual'), ux = review('ux')

/** A friendly verdict above low scores says two things at once. The scores each name something visible, so they win. */
export const agreed = (o: any): string => ['distinctive', 'solid'].includes(o.verdict) && o.scores.reduce((n: number, s: any) => n + s.score, 0) / o.scores.length < 2.75 ? 'weak' : o.verdict

/** How far a review says the product has come, in percent. */
export const visualScore = (o: any) => o?.scores?.length ? Math.round(o.scores.reduce((n: number, s: any) => n + (s.score - 1) / 4, 0) / o.scores.length * 100) : null
export const needsMet = (o: any) => { const n = (o?.needs ?? []).filter((x: any) => x.result !== 'could not tell'); return n.length ? Math.round(n.reduce((k: number, x: any) => k + (x.result === 'met' ? 1 : x.result === 'partly' ? 0.5 : 0), 0) / n.length * 100) : null }
