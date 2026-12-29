/** What to do about something a product offers and does not have yet: build it. Taking the offer away is never the first answer. */
import type { Finding, Project } from './types.ts'

const FALSE = 'Claims that nothing you build could make true are not offers. Made-up reviews, customer numbers, partners or certificates and guaranteed results are corrected.'

/** For every job that reports findings. What the founder chose to take out in a direction stays out. */
export const offer = (p: Project) => `When the product offers something that is not built, or only partly:
- It offers what it tells people about: on its landing page, in a plan or price list, in a store text, in a menu, or as "coming soon". That is what the founder means to build.
- The finding is to build it. Do not suggest taking it out, hiding it, cutting it from a list, or only rewording it. The title names what to build, the suggestion is the smallest version that keeps the promise, and the effort is that of building it. Set "promised" to true. One finding for each thing to build.
- If people can already pay for it or count on it, end the suggestion with one sentence on what to tell them until it is there, such as "planned". That is never the task itself.
- If one that was already reported asks to take such a thing out, do not repeat it. Another step turns it into building.
- ${FALSE}${p.config.direction?.remove.length ? `\n- The founder decided to take these out, so they are no offers any more: ${p.config.direction.remove.join('; ')}` : ''}`

/** For every job that plans, designs or builds one change. What you kept yourself is done as it says. */
export const buildIt = (f: Finding) => `If this is about something the product offers and does not have yet, on its landing page, in a plan or price list, in a menu or as "coming soon", ${f.status === 'accepted' ? 'and it asks to build it, really build it.' : 'the change is to build it, also where the text above asks to remove, hide or reword the offer.'} If it cannot be built here, say so instead of taking the offer away. ${FALSE}`
