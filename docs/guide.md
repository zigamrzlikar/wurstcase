# Deciding what to build next

In the [demo](../README.md#try-the-demo), saving your place in a knitting pattern scores 78. A bug that lets two people pay for the same pick-up slot at a bakery scores 77.

If I'm opening the bakery tomorrow morning, the scarf can wait.

I built Wurstcase because I wanted a second opinion on my backlog. The useful bit is being able to click either score, see where it came from and work out whether I agree.

- [How it works](#how-it-works)
- [One backlog](#one-backlog)
- [Early products](#early-products)
- [Working from evidence](#working-from-evidence)
- [Is this the right product?](#is-this-the-right-product)
- [Design reviews](#design-reviews)
- [Workflows and presets](#workflows)
- [Choose who does the work](#choose-who-does-the-work)
- [A plan before code](#a-plan-before-code)
- [From a finding to a fix](#from-a-finding-to-a-fix)
- [Personas that sign in](#personas-that-sign-in)
- [Personas that bring in others](#personas-that-bring-in-others)

## How it works

Open a project to see its workflow. **Discover** looks for things worth working on. A *finding* can be a missing feature, a bug or a suggestion. The backlog puts those findings alongside requests from people who use your product.

**Build** is where you take a closer look at a proposal, approve a plan or review a draft pull request. You can use Discover on its own and do the work yourself.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/discover-dark.webp">
  <img alt="Crumbline’s workflow branches into browser visits, competitor research and design reviews after the code analysis." src="../assets/readme/discover-light.webp">
</picture>

## One backlog

Open **Discover → Backlog**. Leave **All projects** selected to compare projects, or pick the ones you have time for this week. You can also filter by who asked for the work.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/backlog-dark.webp">
  <img alt="The backlog shows each item’s source, score and status across Loopstitch, Crumbline and Mossbook." src="../assets/readme/backlog-light.webp">
</picture>

Only proven findings, core features, requests and items you kept get a place **In order**. A finding nobody has checked waits under **Not checked yet**, and one the agent couldn't prove goes to **Not proven**. **Check the top 10** tries the ten that would matter most, so you decide how much of your plan goes into checking. **Keep** moves anything into the order without a check.

Click a score to see how Wurstcase arrived at it.

| Part | Points | What counts |
| --- | ---: | --- |
| Impact | Up to 50 | How serious the problem is and how many people run into it. If that information is missing, Wurstcase uses the estimated severity or whether the product needs the feature to work. |
| Evidence | Up to 30 | Whether the agent could reproduce the problem, whether it's a core feature and how many people asked for it. |
| Effort | Up to 20 | A small job gets 20, a medium one gets 10 and a large one gets 0. A request gets 10 until the agent has a plan and a size estimate. |

In Loopstitch, saving the current row and adding your own pattern both get 43 for impact and 15 for evidence. Saving a number in the browser is small enough to earn all 20 effort points. Importing a pattern and splitting it into editable rows gets none. That's the entire difference between 78 and 58.

### Bring in requests

[Connect GitHub, Linear or Jira Cloud](setup.md#connect-your-tools), then add **Bring in requests** to the workflow or run it from **Build**. You can also enter a request yourself, connect a JSON feed in Settings or write an [add-on](add-ons.md).

A local script can send a request to `POST /api/projects/<id>/items`. Set `Content-Type` to `application/json` and use a body like this one.

```json
{
  "source": "Support",
  "items": [
    {
      "title": "Order bread for the whole week",
      "text": "I buy the same loaf every morning. Let me choose the days.",
      "type": "feature"
    }
  ]
}
```

Wurstcase can combine matching titles within a project. If the titles are similar, **The same thing?** lets you decide. You can also select items and choose **Merge into one**. If you've combined two different requests by mistake, expand the score and choose **Take apart**. Wurstcase remembers to keep them separate.

Merging reports doesn't approve the work. By default, an outside request waits until you keep it, approve the selection or choose a design. You can change that behaviour on the **Implement** step. Wurstcase treats imported text as data and leaves the text of secondary reports out of the implementation prompt.

## Early products

If Loopstitch can count rows but forgets which one you were on as soon as you close the app, I'd start there. A better colour scheme can wait.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/core-dark.webp">
  <img alt="Loopstitch needs to save the current row. The first version passes when the same row appears after a reload." src="../assets/readme/core-light.webp">
</picture>

**Analyse** compares what the product promises with what the code does. By default, Wurstcase treats an idea or prototype as early while fewer than 70% of its core features work. You can describe the product in your own words and override the stage under **Idea and stage** in the project settings.

**Missing core features** suggests a build order, the smallest useful version of each feature and a way to check it. These items carry the **Core feature** label. You can keep them, build them or send them to Linear.

The suggested workflow postpones design reviews, launch checks and growth work. It also asks personas and competitor research to skip gaps you already know about. Smaller improvements wait under **Findings → Once the core works**. Choose **Do it now** to bring one back early. The rest return when the project leaves the early stage.

## Working from evidence

A complaint about another app gives you something to check in yours. It tells you very little about how often your own customers run into it.

Turn on **Work from evidence** in the project settings to follow up.

1. **Real complaints** looks at critical App Store reviews, Hacker News comments and public pages about similar products. Wurstcase checks quotes against the source, requires at least two people to mention the same problem and leaves out reviewer names. It skips sites that block automated access.
2. **Personas** are simulated users. Wurstcase gives them goals based on those complaints and checks what happens in your product. You can still run the original personas by hand.
3. **Proof** checks up to ten findings per run against the code and, when available, the running app. Use the evidence filter in **Findings** to see guesses, housekeeping, unchecked items and reports that didn't hold up.

The first five proven findings in this view reflect harm, reach and supporting complaints. The backlog also considers effort, so the order can differ. With this setting on, only proven findings qualify for automatic export to Linear.

## Is this the right product?

Four hundred good findings can still belong to the wrong product. Open **Discover → Direction** and start a review when you want to question the product itself.

1. **The verdict.** An agent writes down who the product is for, what it solves and why somebody would choose it, then looks for evidence against each claim. It can say keep going, narrow the focus, redesign it, change direction or that there isn't enough evidence. Unproven findings are left out, and a verdict that rests on too little is turned into “Not enough evidence”.
2. **Other directions.** Unless the verdict is to keep going, you get two or three, each with screens you can click through and a list of what to keep, change and remove.
3. **Trials.** Personas try the same task in today's product and in each direction, without knowing which one the review prefers. Today's product can win.
4. **The case against.** Another agent argues against the favourite and plans a small test with real people. Personas are played by an agent, so they can't tell you what people want.
5. **Your choice.** Nothing changes before you choose, and keeping today's version is always one of the choices. A new direction goes to every agent from then on. Findings it needs move up, those that no longer matter are set aside, and the way there is split into steps that each wait for your yes. You can take the direction back.

A review is a series of jobs. If it reaches the weekly limit from Settings, it pauses and asks once. **Go on anyway** covers the rest of that review and leaves the limit as it is. Wurstcase also suggests one when at least four proven findings come back to the same complaint, or when at least three personas, and more than half of them, gave up. It never starts one by itself. It doesn't read usage data yet.

## Design reviews

For a web app, **Improve UX** tries the main task and checks whether the experience meets the user's needs. **Improve visual design** looks at desktop and phone screenshots. If the agent calls something generic or AI-made, it needs to explain which choices don't fit the product. A single design choice isn't enough for an “obvious” verdict.

Both steps use the same research for 30 days by default. You can change the sources or the reuse period. The agent searches by product category and can open public Mobbin examples and sites you specify. For Dribbble and X it uses search results only. Open **What it needs** to see the references.

Suggested changes go into the backlog. A workflow can branch on the visual design score or the percentage of user needs the app meets.

## Workflows

I'd start with **Requests only** if I already had a pile of issues to sort through. If I had a prototype and no users, I'd start with **Fits this project** and check whether Wurstcase understood the idea.

### Presets

Open **Presets** on either side of the workflow. Changing one side leaves the other alone. You can edit the result or undo the change.

| Discover | What it does |
| --- | --- |
| Requests only | Imports requests without running research. |
| Quick look | Reads the code and runs a short round of persona visits. |
| Market first | Looks at competitors and complaints before drafting a plan. |
| Design review | Reviews the experience and visual design, then runs persona visits. |
| Fits this project | Uses the suggested steps for the product's stage, platform and plans. |
| Everything | Adds more research and checks. This uses the most of your agent allowance. |

| Build | What it does |
| --- | --- |
| By hand | Waits for you to press **Build** on a finding. |
| Quick wins | Picks up to three small jobs for draft pull requests. |
| Pick, vote, build, try | Lets you choose designs and sends personas to try the changes. |
| Approve, then build | Shows you a shortlist. Only the items you approve go ahead. |
| A way for each type | Routes bugs, features and design changes through different steps. |
| Everything, with your yes | Adds an independent review, approval and a comparison with the original. |

### Change the steps

Open **Edit** on a project. Drag from the dot on a step to another step, or drop it on empty space to add one. Moving a card only changes the layout. Edits save immediately and you can undo them. **Run workflow** follows the connections.

| Step | What you get |
| --- | --- |
| Index | A list of files, languages, scripts, tests and recent Git activity. This runs without an agent. |
| Analyse | A comparison of the idea with the code, including features, risks, readiness and suggested personas. |
| Document | A project overview, optionally saved to your notes. |
| Launch plan | Phases and tasks, optionally saved to your notes. For an early product you get a build plan. |
| Competitors | A web comparison with links to sources, and a view of how it found each product. |

You can repeat a step with different instructions, personas, effort or cost limits. Many steps offer their own presets. A custom step can ask the agent to read the code or research a question online.

**How it found them** on the Competitors step shows the last research as a workflow: what it started from, the searches it made, the products it considered and why it compared or left out each one. **Keep** puts a product in every later run and **Reject** leaves it out. You can add one yourself by name or address. Later steps stop using a rejected product at once. The comparison itself changes with the next run. Research from before this view has only its searches and pages, so the reasons are marked as not recorded.

**Decisions** can use a number, an agent's judgement or your answer. For example, check for new commits before repeating an analysis. You can limit how often a branch loops back, skip recent work or use **Sort by type** to run several branches. A failed step waits for **Continue** unless you've told it to carry on.

**Pick findings** starts with the highest ranked items that match your filters. You can ask the agent to pick and explain its choices instead. Add a vote to compare two designs at a time. The winner faces the next option until you settle on one. You can submit your own design or ask for another.

You can exclude sources, add a pause or ask for approval before the agent writes any code. Afterwards, you can have a persona try the change and get a notification when it's done. The [workflow notes](custom-workflows.md) explain what passes from one step to the next.

### Code and schedules

Under **Read from**, choose your local folder, including uncommitted changes, or GitHub. For GitHub, Wurstcase uses the most recently updated branch among `main`, `master` and `develop`. It keeps a separate copy under `clones` in its data folder.

Scheduled jobs are off by default. Once enabled, the scheduler repeats jobs you've run at least once. When the last index is a week old, Wurstcase checks for new commits and reruns the workflow if it finds any.

Persona visits repeat weekly. Competitor research and, if enabled, complaint research repeat every 30 days. You can change these intervals per project. Wurstcase checks for overdue jobs when you start it again.

## Choose who does the work

In **Settings**, choose the agent, model and effort separately for Discover and Build. You can override them for one step or a single finding.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/building-dark.webp">
  <img alt="An agent is working on the bakery’s pick-up slots while a reminder feature waits its turn." src="../assets/readme/building-light.webp">
</picture>

Open a card to follow the job. Wurstcase runs one job per project at a time so two agents don't compete for the same dev server. Different projects can run in parallel.

Once the job ends, you can continue a saved conversation in Claude Code or Codex. On macOS, open it from the job panel. Elsewhere, copy the command. Wurstcase supplies the conversation ID for Claude Code sessions that don't appear in the resume list. Conversations containing test credentials aren't saved.

## A plan before code

One of the demo plans lets customers repeat their last bakery order. The agent can work out which files to change. Whether “the same again” includes yesterday's pick-up time is a question for the person running the bakery.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/readme/build-dark.webp">
  <img alt="The Build page puts pull requests to review, plans to approve and new requests first." src="../assets/readme/build-light.webp">
</picture>

A plan covers the approach, files, steps, estimated size and how to check the result. By default, medium and large plans wait under **Build → Plan to approve**. A small plan also waits if it has a question or involves sign-in, permissions, payments, stored data or private information. You can approve it, request changes or leave it while other work continues.

In **Settings → Before anything is built**, choose which plans need approval. **Every plan**, **Medium and large** and **Only large** all keep the extra checks for sensitive changes and questions. **None** still writes a plan and proceeds automatically. **No plans** skips planning entirely. Planning uses your agent allowance. Updating an existing pull request skips the new plan.

## From a finding to a fix

[Connect GitHub](setup.md#connect-your-tools) and choose **Fix and open a draft pull request** on a finding. Here's what happens when you build locally.

1. The agent works in a separate clone of the latest code on GitHub. If it can't find the problem or needs a decision, a new package or a deployment change, it stops and explains why.
2. For a bug or a UX problem, the agent first writes one new test that shows it. Wurstcase runs that test on the old code, where it has to fail, and again on the finished change, where it has to pass. If the agent alters the test while fixing, Wurstcase puts it back. The test stays in the pull request as its own commit. When there's no such test, the finding and the pull request say why, for example because the problem is about how something looks or because the project has no Jest, Vitest or Node tests. The fix then goes ahead without one.
3. Wurstcase runs the available type checks, lint, tests and build without network access. On Linux this requires `bubblewrap`. If a check fails, Wurstcase checks the original code too. The agent gets one attempt to repair a new failure or a test that still fails. If it still fails, there's no pull request. Python projects have no automatic checks yet.
4. Wurstcase opens a draft for each changed repository on a `factory/…` branch. A linked issue in the same repository can close when you merge. Wurstcase never merges or force-pushes.
5. On macOS and Windows, Wurstcase can start the changed app locally for a [browser retest](safety.md#isolated-checks-and-retests). By default, the original persona tries the change if available. You can also choose an independent persona. A **Fixed** result needs reproducible steps and a screenshot. Wurstcase records the outcome on the finding and tries to add it to the PR. If there's no web page to try, the result is **Could not tell**.

**Improve the fix** adds a commit based on the feedback. **Try it again** repeats just the retest. Both pick up changes you pushed to the branch. If you left edits in Wurstcase's clone, it saves them on a `kept/…` branch before updating.

You can also configure **Implement** to hand the task to Claude Code on the web. The checks above describe the local path.

## Personas that sign in

A persona can visit a public URL or a local dev server. To try the product as a paying customer, use an [add-on](add-ons.md) that starts a private copy with a fresh test account. The built-in offline dev server runs on macOS and Windows. Pick a plan for one visit in the persona panel or set a default in the project settings.

## Personas that bring in others

Suppose a customer invites a teammate. Opening the link in the customer's own browser would tell you very little about whether the invitation works.

A persona can invite a guest through the product's own referral or invitation flow, hand a task to someone in another role or ask for a second opinion. The guest opens the link in a separate browser, signed out, on the same test copy. They check whether the product recognises the invitation. If there's no way to invite someone, the persona can report that too.

Each guest counts as a separate visit and appears under the host's report. Under **Personas → Set up**, the defaults allow two guests per step and one per persona. Set the total to zero to disable guests. Guests can't invite more guests. The weekly usage limit stops new guests, and projects without a web page can't use guests.

The test copy stays open until the last guest leaves. Restarting Wurstcase ends the copy, so any guest still waiting will fail with an explanation. To add another reason for inviting a guest, see `REASONS` in [server/guests.ts](../server/guests.ts).
