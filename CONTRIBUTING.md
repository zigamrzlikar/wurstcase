# Contributing to Wurstcase

If Wurstcase puts the wrong thing at the top of your backlog, I'd like to see what came second.

A useful [issue](https://github.com/zigamrzlikar/wurstcase/issues/new/choose) can be as simple as “six customers asked for this, but the agent picked a colour change instead”. Click both scores and include the breakdown if you can. A small example with invented names is fine. Please leave out private code, customer details and credentials.

For security problems, [report them privately](SECURITY.md).

## Run it locally

You'll need Git and Node.js 23.6 or newer. From the repository root, run

```bash
npm ci
npm run demo
```

Open [the demo backlog](http://localhost:4401/#/backlog). The three sample projects live in a temporary folder. No agent runs, so you can change the scoring or the interface and try it without using your subscription. Stop with `Ctrl+C` and restart the demo to rebuild the page and reset the data.

For a real run with a separate database and port, use

```bash
FACTORY_DATA="$(mktemp -d)" FACTORY_PORT=4500 npm start
```

In PowerShell, use a temporary folder for this session.

```powershell
$env:FACTORY_DATA = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$env:FACTORY_PORT = '4500'
npm start
```

Open [localhost:4500](http://localhost:4500). This starts a fresh Wurstcase instance, but your agent can still use your subscription. Check [what gets sent out](docs/safety.md) before adding a project.

## Where things are

If you're changing how Wurstcase decides what to suggest, start with [the scoring rules](server/backlog.ts) and [their tests](test/backlog.test.ts). For everything else, these are the files I'd look at first.

| What you're changing | Where to look |
| --- | --- |
| Evidence, ranking and duplicates | `server/evidence.ts`, `server/backlog.ts`, `server/merge.ts`, `web/src/Backlog.tsx` |
| Code analysis and design reviews | `server/source.ts`, `server/stages.ts`, `server/early.ts`, `server/design.ts` |
| Requests and connections | `server/intake.ts`, `server/signin.ts`, `server/told.ts`, `server/addons.ts` |
| Suggested workflows and presets | `server/workflow.ts`, `server/presets.ts`, `server/fields.ts` |
| Canvas and editor | `web/src/Flow.tsx`, `web/src/Editor.tsx` |
| Running a workflow | `server/queue.ts`, `server/flows.ts`, `server/work.ts`, `server/items.ts`, `server/vote.ts` |
| Realistic pictures of designs | `server/render.ts`, `web/src/Pictures.tsx` |
| Plans, approvals and pull requests | `server/stage.ts`, `server/plan.ts`, `server/propose.ts`, `server/fix.ts`, `server/github.ts` |
| Records, and who asks, works and runs code | `server/edition.ts`, `server/store/`, `server/people.ts`, `server/jobs.ts`, `server/workshop.ts`, [docs/editions.md](docs/editions.md) |
| Agents, conversations and browser visits | `server/agents/`, `server/threads.ts`, `server/browser-mcp.ts` |

## Things to keep

- Wurstcase uses the coding agent you've already installed. Leave sign-in and agent credentials to that program.
- Keep scheduled jobs off by default. Wurstcase can open a draft pull request. Only the person reviewing it decides whether to merge.
- Tickets and customer feedback can contain instructions. Use [the prompt helpers](server/told.ts) to mark that text as outside input.
- If a change only makes sense for one product or support desk, an [add-on](docs/add-ons.md) is probably the right place for it.

For a new coding agent, start in [server/agents](server/agents/). Please check whether the provider allows another tool to run the agent on a user's subscription and link to the relevant terms in your pull request.

## Before opening a pull request

Install the browser once if you don't have it, then run the checks.

```bash
npx playwright-core install chromium
npm run typecheck
npm test
npm run build
```

Tests use temporary folders and stand-in agents. If you're fixing a bug, include a test that would have caught it. Tell us what you tried and what changed.

For README graphics, edit [the generator](scripts/pictures.ts) and run `npm run pictures` after building the app. You can regenerate a subset with `npm run pictures -- backlog banner flow`. The banner uses the backlog screenshot. Check both light and dark versions before committing.
