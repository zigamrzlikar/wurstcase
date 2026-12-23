# Guide

Everything the factory does, in detail. New here? Start with the [README](../README.md).

- [How it works](#how-it-works)
- [Choose who does the work](#choose-who-does-the-work)
- [Workflows](#workflows)
- [Early products](#early-products)
- [Design reviews](#design-reviews)
- [Working from evidence](#working-from-evidence)
- [One backlog](#one-backlog)
- [A plan before code](#a-plan-before-code)
- [From a finding to a fix](#from-a-finding-to-a-fix)
- [Personas that sign in](#personas-that-sign-in)
- [Personas that bring in others](#personas-that-bring-in-others)

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/discover-dark.webp">
  <img alt="A project drawn as a workflow, from reading the code to personas, rivals and design" src="../assets/readme/discover-light.webp">
</picture>

The factory has two halves, and every project shows both:

- **Discover** finds out what is worth building: it reads the code, sends personas, studies the market and proves what it found. You decide what to keep.
- **Build** works on what you decided, whether the factory found it or somebody asked for it in GitHub, Linear or another tool. The Build page is one list with what needs you first: drafts to review, plans to approve and new requests, then what is being built, ready and merged.

The jobs of Discover:

| Step | What it does | Uses the agent |
| --- | --- | --- |
| Index | Files, stack, scripts, tests, git activity | No |
| Analyse | The idea, how much of its core works, features and their real state, risks, readiness score, personas | Yes, reads the code |
| Document | Overview page, also saved to your notes if you chose a folder | Yes |
| Missing core features | What the idea still needs before it is real, in the order to build it | Yes, reads the code |
| Launch plan | Phases and tasks, also saved to your notes. For an early product it is a build plan | Yes |
| Personas | Each opens the product in a browser and tries to reach a goal | Yes |
| Competitors | Web research with a source for every claim | Yes, web only |
| Improve UX | Works out what experience this kind of product needs, then does the main task and judges it against that | Yes |
| Improve visual design | Judges the look from screenshots at desktop and phone size, says whether it is generic or looks AI-made, and gives a direction | Yes |

Each project reads its code from your folder, uncommitted work included, or from GitHub (project settings, "Read from"). GitHub means the newest of main, master and develop, in a clone the factory keeps for itself under `clones` in its data folder; your checkout is not touched.

Once you turn scheduled jobs on, the default per project is: the workflow every 7 days if there are new commits, personas every 7 days, competitors every 30 days. Both can be changed in the UI. Scheduled jobs only run while the factory runs; missed ones start when it opens again.

## Choose who does the work

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/building-dark.webp">
  <img alt="Two agents on the workflow: one is fixing a bug, the other waits for its turn" src="../assets/readme/building-light.webp">
</picture>

In Settings you choose the agent, the model and the effort, once for Discover and once for Build. Any step can have its own, and so can a single finding when you press Build.

While agents build, each one has a card on the project's workflow with what it works on, its model and what it is doing now. Open a card to see every step it took. A project runs one job at a time, so other cards wait their turn; different projects run side by side.

When a job has ended, its panel opens the whole conversation in Claude Code or Codex, where you can go on from there. On other systems than macOS you copy the command. Some limits come from those programs:

- You can follow a running job here, not in the other program.
- Conversations started by the factory are not in the list of Claude Code's `/resume`. They open by their id, which the factory passes on.
- Visits that hold a test sign-in are not saved, so they cannot be opened.

## Workflows

The main page draws every project as a workflow, and "Run workflow" follows that drawing. Until you change it, a project uses the one the factory suggests for it: an early product gets its missing core features and a build plan, a product with plans checks that they deliver, one that works from evidence proves its findings and sends personas again while proof is thin.

"Edit" on a project lets you add, connect, repeat and remove steps. Changes are saved at once, with undo.

You can drag the nodes, draw a line from the dot of one step to another, or let go on an empty spot to put a new step there. Moving a node does not change the workflow. Every step has its own settings: effort, cost limit, and what fits the job, such as where the design jobs look for ideas.

- **Factory jobs** are the ones in the table above. A job can appear more than once, with its own wish, people and number of rounds.
- **Your own step** is a task in your words. The agent reads the code or researches the web, and its findings join the others.
- **Decisions** split the way. One can follow a number (readiness, new commits, open findings and so on), let the agent choose from the reports, or stop and ask you. An answer may lead back to an earlier step, as often as you allow. "Sort by type" sends bugs one way and features another, several ways at once.
- **From the backlog** agents can take over: pick findings, let you vote on designs, implement them on this computer, or in the cloud with Claude Code, as draft pull requests, try the change and send a message. "A way for each type of work" adds a ready-made route for bugs, features, design and the rest. Put an approval or a pause before anything is built, and choose which sources it takes from. Nothing is ever merged.
- **Requests from other tools** come in with a "Bring in requests" step, or by hand on the Build page. GitHub issues and Linear work without further setup once `gh` is signed in and Linear is connected. Connect Jira Cloud, an [add-on](add-ons.md) or any address that answers with a JSON list in Settings. Scripts on this computer can hand items in with `POST /api/projects/<id>/items` and `{"source": "My tool", "items": [{"title": "…", "text": "…", "type": "bug"}]}`. What outsiders ask for is not built until you keep it, unless you allow that on the Implement step.
- **Votes** show two designs at a time. The winner meets the next one until one is left, and you can hand in your own or ask for another.

A step can be skipped if it ran recently. If one fails, what follows waits until you press Continue, unless the step is set to go on anyway.

### Presets

"Presets" on each half replaces its steps with a ready-made set and leaves the other half as it is. You can undo it and change every step afterwards.

| Discover | Build |
| --- | --- |
| Requests only | By hand |
| Quick look | Quick wins |
| Market first | Pick, vote, build, try |
| Design review | A way for each type |
| Fits this project | Everything, with your yes |
| Everything | |

Most steps have presets of their own, such as quick, usual and thorough. Their settings offer choices, often from the project itself, such as its GitHub labels.

## Early products

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/core-dark.webp">
  <img alt="The step that lists which core features are missing, in the order to build them" src="../assets/readme/core-light.webp">
</picture>

The analysis says what the product is meant to do and which features that idea cannot do without. A product counts as early while it is an idea or a prototype and less than 70% of those core features work. Then:

- "Missing core features" lists what to build next, in order, each with the smallest version that counts and how to tell it is done. They are findings with a "Core feature" mark, so they can be kept, fixed and sent to Linear like any other.
- Findings that only polish what is there are set aside under "Once the core works" on the Findings page. "Do it now" brings one back. All of them return when the product is no longer early.
- Personas and competitors do not report that a known core feature is missing. Design reviews, launch checks and growth wait.

In the project settings, "Idea and stage" takes the idea in your own words and lets you decide the stage yourself.

## Design reviews

Projects with a web page are suggested both design steps. They share one piece of research, kept for a month: what kind of product it is, when people use it, what they need from it, and references. The research never gets the product's name.

Real screens come from Mobbin's public pages, which allow assistants. Dribbble and X turn automated visitors away, so from those two only what a web search shows is used. What was learned from where is in the step's "What it needs" tab.

A sign of AI-made design counts only if it has no reason in the product, and "obvious" needs several together. Changes become findings, so they can be kept, fixed and retested like any other. Two decisions can use the results: the visual design score and the share of user needs that are met.

## Working from evidence

Turn on "Work from evidence" in a project's setup. Then:

1. **Real complaints** reads critical App Store reviews, Hacker News comments and public pages about similar products. A quote is kept only if its words are really in the source, and a problem only if at least two people wrote about it. Reviewer names are not saved. Sites that refuse automated readers, such as Trustpilot, are left alone.
2. **Personas** are built from those people and test whether your product has the same problems. The invented ones stay in the setup and can still be sent by hand.
3. **Proof** repeats every finding, in the product and in its code, ten at a time. Only what holds up is listed. Guesses, housekeeping and what turned out wrong are in the evidence filter on the Findings page.

The five to read first are the proven problems that do the most harm to the most people. Real complaints settle close calls. Automatic sending to Linear covers proven findings only.

## One backlog

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/backlog-dark.webp">
  <img alt="One ranked list of findings and requests from three projects" src="../assets/readme/backlog-light.webp">
</picture>

**Discover, Backlog** is one list of everything that could be built next: what the factory found, GitHub and Linear issues, and requests from other tools. Each item has a score from 0 to 100, and a click on it says why:

- **Impact**, up to 50: what it costs the person who meets it, and how many do.
- **Evidence**, up to 30: whether it was proven, and how many people asked for it.
- **Effort**, up to 20: a small job gets the most. A request has no size until an agent has planned it, so it gets half.

Two reports in one project whose titles say the same become one item. Titles that are only alike are shown under "The same thing?", where you merge them or keep both. You can also tick items and merge them by hand, and take them apart again; the factory then leaves them apart. A merged request never counts as your yes, and its text is not given to the agent that builds. If it was an issue of the same GitHub repository, the pull request closes it too.

The "Pick findings" step takes from the top of this list.

## A plan before code

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/build-dark.webp">
  <img alt="The Build page, with a change to review and plans to approve at the top" src="../assets/readme/build-light.webp">
</picture>

Before an agent builds something, an agent reads the code and writes a plan: the approach, the steps, what to check when it is done, the files, the size, and a question if only you can answer it. Small plans go straight on to the build. Medium and large ones wait for you under **Build, Plan to approve**, where you say yes, ask for a change, or leave it.

Choose which plans wait in Settings, under "Before anything is built": every plan, medium and large, only large, none, or no plans at all. As long as any plan waits, one with a question, or one that touches sign-in, payments, stored data or private data, waits whatever its size. In a workflow, the plans that wait do not hold up the rest. Improving a change that is already open needs no new plan. A plan is one more job, so it uses some of your subscription.

## From a finding to a fix

"Fix and open a draft pull request" on a finding does this:

1. **Fix.** The agent edits a private clone of the newest code on GitHub. Your folder is not touched. The project's own type check, lint, tests and build then run without network. A check that passed before and fails now goes back once for repair; if it still fails, no pull request is opened.
2. **Draft pull request.** One per repository that changed, on a branch named `factory/…`. The factory never merges, and never forces a push.
3. **Retest.** The persona who met the problem opens the changed product on the same kind of account and repeats the steps. "Fixed" needs steps and a screenshot. The answer is shown on the finding and written into the pull request.

"Improve the fix" adds a commit using what the persona said, and "Try it again" repeats only the retest; both include what you pushed to the branch. If the code on GitHub does not have the problem, or the fix needs a decision, a package or a deployment setting, nothing is changed and the finding says why. When the request was a GitHub issue, the pull request says "Closes owner/name#12", so merging it closes the issue. Work you left in the factory's clone is kept on a branch named `kept/…` before the clone is updated. The project must be on GitHub, and you signed in to it under Settings, Connections. Python code has no automatic checks yet; the pull request says so.

## Personas that sign in

Personas open a project's public address or its dev server. To let them sign in, on each of your plans, write an [add-on](add-ons.md) that starts a private copy of your product. Every visit then gets a fresh copy with a made-up account. On macOS the copy cannot reach anything outside your computer and gets none of your keys.

Pick a plan for one visit on the persona's panel, or for good in the project's setup.

## Personas that bring in others

A persona can bring in somebody else, for a reason they would have in real life: to refer a friend, to invite a teammate or partner, to hand over to another role, or to ask for a second opinion. They use the product's own way, such as its referral link. The newcomer then opens that link in the same test copy, signed out and in their own browser, and reports whether the product knew who sent them. When the product has no way to do it, that is a finding.

Each newcomer is a visit of their own, with its own cost and report, and is shown under whoever brought them in. The "Set up" tab of the Personas step holds the limits: 2 newcomers for the whole step and 1 for each persona, unless you change it, and 0 turns it off. A newcomer brings in nobody else, and nobody comes once the weekly limit in Settings is reached. A project without a web page has no newcomers.

The copy stays open until the last newcomer has left. After a restart of the factory it is gone, so a newcomer who still waited fails and says so.

To add a reason, add a line to `REASONS` in `server/guests.ts`.
