# Custom workflows

Why: the suggested workflow stays the default, but every part of it can be moved, changed and extended, up to agents that implement what was found.

## Decisions

- **Positions are not part of the workflow.** `config.places` holds where you put the nodes, so moving one does not turn the suggestion into your own workflow. Without places the canvas arranges itself.
- **Steps may be loose.** A step nothing leads to is kept, shown as "Not connected", and never runs. At least one step must be connected.
- **One canvas.** What the factory finds and what other tools ask for meet in the backlog, and building starts there. In a saved workflow the backlog keeps its old name, `linear`: a link from it starts steps once everything before it has ended. A step behind it never leads to it again, so only a decision can go back.
- **Several sources.** Findings, Linear and every "Bring in requests" step that leads nowhere stand in front of the backlog. `config.skips` names the sources that building leaves alone. It is not part of the workflow, so a suggestion stays a suggestion. Something that came from two sources is taken if one of them counts.
- **Waiting.** A `wait` step holds for your approval, some hours, a time of the day, or until few enough changes wait for your review. An approval names what was picked, and only what you let through goes on. Your yes also counts for requests from outside. "Not now" ends that way and leaves the backlog as it is. A pause survives a restart, and you can end it early.
- **Old places are joined.** Building used to stand on a row of its own. A canvas saved like that is drawn with that half moved behind the findings.
- **Findings travel along the links.** Pick and intake steps put findings on their way, sorting splits them by type, and tryout and review steps hold back what did not stand up. Without any of these before it, a step chooses by its own settings.
- **One list of settings** (`server/fields.ts`) is used to check what comes in, to draw the set-up panel, and to look values up while a job runs. A new kind of node needs only its fields, its stage and its icon.
- **Voting** compares two designs at a time. The winner meets the next until the limit, or until somebody says "use this one". Designs are drawn as static pages, shown without scripts or network. The chosen one goes to the agent that implements it.
- **Agents still open drafts only.** Local agents work in their own clones and their change is checked. A cloud agent is a Claude Code session on the web; its pull request is recognised by a mark in its text.
- **Messages** go to this computer, Slack, Discord or a webhook. Addresses are kept in the Keychain, or the keyring on Linux.

- **A route for each type of work.** Bug: personas try to hit it, check, right behaviour, fix, independent review. Feature: use it as it is today, suggested experience, vote, independent review, build, compare before and after. Design: vote, build, retest. Other: implement, retest. What the steps learn is kept in `Finding.work` and given to whoever builds it.
- **Independent** means somebody who neither reported the problem nor tried it before. If every persona did, a newcomer goes.
- **Requests from outside are data.** `server/told.ts` marks their text in prompts. They do not go to Linear on their own and are not built until somebody keeps them or a design was chosen.
- **Products without a web page** (an iPhone app): personas follow the code and say so, and trying or comparing a change ends in "could not tell".

## Left out on purpose

- Other people voting from their own computers. The factory answers only pages on this computer. Opening it up, or messaging people, is a decision for the owner.
