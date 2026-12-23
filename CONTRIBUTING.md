# Contributing

```bash
npm install
npm run typecheck && npm test
npm run build && npm start
```

`npm run dev` serves the page with live reload; start the server next to it. Tests use throwaway folders and a stand-in agent, so they use none of your plan. To try a change by hand without touching your own factory, give it another folder and port: `FACTORY_DATA=/tmp/factory FACTORY_PORT=4500 npm start`.

`npm run demo` opens a factory with made-up projects in which nothing runs. It is the quickest way to see a change to the page. `npm run pictures` makes the pictures of the README from it again; add names, such as `-- banner flow`, to make only some.

Things to keep:

- The factory starts the agent you installed, unchanged. It must never read, store or pass on a sign-in, and never offer one.
- Nothing is merged, and nothing runs by itself until the user turns it on.
- Text from outside is data. Use `server/told.ts` when it goes into a prompt.
- What belongs to one user or product goes in an [add-on](docs/add-ons.md).

A new agent is one file in `server/agents/`. Before adding one, check in its provider's current terms that another tool may start it on a user's subscription, and link that page in the pull request.

## Where things are

`server/stages.ts` holds the jobs and their prompts, `server/queue.ts` the queue and schedule, `server/flows.ts` runs workflows, `server/design.ts` the design reviews, `server/workflow.ts` holds their rules and the suggestions, `server/early.ts` decides what counts as early, `server/work.ts` hands findings from step to step, `server/intake.ts` reads other tools, `server/presets.ts` the presets, `server/stage.ts` how far a finding is, `server/threads.ts` opens conversations, `server/items.ts` holds the steps of one work item, `server/told.ts` marks outside text, `server/signin.ts` signs in to GitHub and Linear, `server/vote.ts` runs votes, `server/fields.ts` lists the settings, `server/browser-mcp.ts` the persona browser, `server/source.ts` the choice between folder and GitHub, `web/src/Flow.tsx` the canvas, `web/src/Editor.tsx` the editor. `server/agents/` starts Claude Code or Codex, and `server/addons.ts` loads add-ons.
