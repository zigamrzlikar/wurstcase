<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/banner-dark.webp">
  <img alt="Wurstcase helps you decide what to build next across your projects." src="assets/readme/banner-light.webp">
</picture>

<p align="center">
  <a href="https://github.com/zigamrzlikar/wurstcase/actions/workflows/check.yml"><img alt="Checks" src="https://github.com/zigamrzlikar/wurstcase/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Apache 2.0 licence" src="https://img.shields.io/badge/licence-Apache_2.0-cf4419"></a>
  <img alt="Node 23.6 or newer" src="https://img.shields.io/badge/node-23.6%2B-cf4419">
  <img alt="macOS, Windows and Linux" src="https://img.shields.io/badge/macOS_%7C_Windows_%7C_Linux-cf4419">
</p>

<p align="center">
  <a href="#try-the-demo">Demo</a> · <a href="#how-it-works">How it works</a> · <a href="#run-it-on-your-own-project">Setup</a> · <a href="#what-leaves-your-computer">Privacy</a> · <a href="docs/guide.md">Guide</a>
</p>

My favourite feature in any of my projects is usually the one I came up with five minutes ago.

Give me another five minutes and I'll have a perfectly reasonable explanation for why the entire product depends on it.

I built **Wurstcase** because I wanted a second opinion on what to build next. How does that feature compare to the one people keep asking for? And how much of what I promised in the README actually works?

Wurstcase runs locally with **Claude Code** or **Codex**. It reads your code, compares your product with competitors and tries it in a browser. It ranks what it finds alongside your own ideas and requests from GitHub, Linear and Jira. You can see why something made it to the top of the backlog and decide whether you agree.

## Try the demo

You'll need Git and [Node.js](https://nodejs.org) 23.6 or newer. The demo comes with three fictional projects and runs without an agent, so you can poke around without using up any of your subscription.

```bash
git clone https://github.com/zigamrzlikar/wurstcase.git
cd wurstcase
npm install
npm run demo
```

Open the [backlog](http://localhost:4401/#/backlog) and look at the two entries for **Loopstitch**, a knitting app.

You can let people add their own patterns, or you can save the row they're on when they close the app. I'd be quite tempted to build the pattern importer. It sounds like more fun.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/backlog-dark.webp">
  <img alt="The backlog ranks findings and requests across three projects and shows the scores behind the order." src="assets/readme/backlog-light.webp">
</picture>

The whole point of Loopstitch is to remember where you left off. At the moment, it does that for as long as you keep the app open.

Click the scores, **78** and **58**. Both features get the same points for impact and evidence. The 20-point difference comes down to effort. Saving the current row in the browser is a small change. Importing a pattern and splitting it into editable rows is quite a bit more work.

Open [Missing core features](http://localhost:4401/#/p/loopstitch/core) to see what Wurstcase suggests for the first version. In this case, you should be able to close the app on row 24, come back tomorrow and still be on row 24.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/core-dark.webp">
  <img alt="Loopstitch needs to remember the current row for its first version. Adding custom patterns can wait." src="assets/readme/core-light.webp">
</picture>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## How it works

Each project has its own workflow. If you're still working on the first version, **Discover** can compare what your README promises with what the code actually does. If you already have users, you can bring in their requests, merge duplicate reports and see how many people asked for the same thing.

The backlog gives each item up to 50 points for impact, 30 for evidence and 20 for how little work it takes. I find the breakdown more useful than the total. There's a fairly big difference between “two competitors have this” and “six of our customers have asked for it”.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/flow-dark.webp">
  <img alt="Discover can review code and design, run browser visits and compare competitors. In Build you choose a task, approve the plan if needed and review the draft after the agent makes and retests the change." src="assets/readme/flow-light.webp">
</picture>

### Once you've picked something

You can leave it there or have **Build** take it through to a draft pull request on GitHub. By default, the agent writes a plan first. Medium and large changes wait for your approval. Even a small change waits if the agent has a question or the work touches sign-in, permissions, payments, stored data or private information.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/build-dark.webp">
  <img alt="The Build page puts a draft ready for review, two plans waiting for approval and three new requests at the top." src="assets/readme/build-light.webp">
</picture>

<details>
<summary>How a browser visit turns into a fix</summary>

In the demo, [Nina](http://localhost:4401/#/p/crumbline/persona-nina) is an AI persona trying to order sourdough and two croissants from Crumbline. Her 7:30 pick-up slot disappears during checkout. She goes back to choose another time and finds an empty basket.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/persona-dark.webp">
  <img alt="Nina’s visit to the demo bakery, with screenshots of the shop, basket, checkout error and empty basket." src="assets/readme/persona-light.webp">
</picture>

Those are two separate bugs. On the [Build page](http://localhost:4401/#/build), the agent is still working on holding the slot. The basket fix is ready for review in draft PR #57. When Nina tries again, the bakery offers her 7:45 and she still has her bread and both croissants.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/finding-dark.webp">
  <img alt="The agent reproduces the empty basket, fixes it and runs the tests. Nina retries the order on draft PR #57. You review the change." src="assets/readme/finding-light.webp">
</picture>

</details>

<details>
<summary>Project overview, competitor research and the workflow editor</summary>

<br>

You can check on all your projects without opening each one individually.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/projects-dark.webp">
  <img alt="Three projects with recent visits, findings and work in progress." src="assets/readme/projects-light.webp">
</picture>

The competitor report shows which features other products have and links to the sources.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/rivals-dark.webp">
  <img alt="Crumbline compared with three other bakeries, feature by feature." src="assets/readme/rivals-light.webp">
</picture>

You can start with a preset, move steps around or add your own. Here's the part of Crumbline's workflow that turns backlog items into pull requests.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/building-dark.webp">
  <img alt="The Crumbline workflow with one fix in progress, another queued and a draft pull request open." src="assets/readme/building-light.webp">
</picture>

</details>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## Run it on your own project

Stop the demo with `Ctrl+C`. Install and sign in to [Claude Code](https://code.claude.com/docs) or [Codex](https://developers.openai.com/codex/cli), then run this from the same directory.

```bash
npm start
```

Open [localhost:4400](http://localhost:4400), choose your agent and point Wurstcase at the folder where you keep your projects. I'd start with one repo to see how much of your plan the first run uses.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/setup-dark.webp">
  <img alt="Setup with Claude Code selected and three repositories found in a local projects folder." src="assets/readme/setup-light.webp">
</picture>

If the **Persona browser** is missing, click **Get it** during setup. To open draft pull requests, you'll need a repo on GitHub and a [GitHub connection](docs/setup.md#connect-your-tools).

I built this on a Mac. The tests run on macOS, Windows and Linux. On Windows, you can run the commands above in PowerShell. You don't need WSL.

## What leaves your computer

Wurstcase runs locally. **Your coding agent sends the code it reads to its provider**, just as it does when you use it directly.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/privacy-dark.webp">
  <img alt="Wurstcase stores findings and plans locally. Prompts and code go to the agent provider, research queries go to the web, and draft pull requests and issues go to connected services." src="assets/readme/privacy-light.webp">
</picture>

- Browser visits run against a temporary copy of your app. It uses your project's `.env`, so check which services it points to. By default the browser blocks writes, but your server can still make changes when it handles a request.
- The agent makes fixes in a separate clone. If a previously passing check fails and the agent can't fix it on the next attempt, Wurstcase stops before opening a PR. Python projects don't have automatic checks yet.
- **Wurstcase never merges a pull request.** That's up to you.
- Scheduled jobs are off by default. Jobs count towards your subscription. If the agent would use API billing, Wurstcase waits for you to enable it in Settings.

Read the [safety notes](docs/safety.md) and check the terms for [Claude Code](https://code.claude.com/docs/en/legal-and-compliance) or [Codex](https://learn.chatgpt.com/docs/auth) before scheduling jobs.

## Contributing

This is v0.1. The planning step in particular hasn't had much real-world use yet. If it comes up with a ridiculous plan for a two-line fix, I'd love to see what you asked it to do and what it suggested. [Open an issue](https://github.com/zigamrzlikar/wurstcase/issues) and leave out anything private.

The [contributing guide](CONTRIBUTING.md) covers the codebase and how to run the tests.

- [Guide to workflows, presets and personas](docs/guide.md)
- [Connections, subscriptions and data storage](docs/setup.md)
- [Add-ons for test accounts and other sources of requests](docs/add-ons.md)
- [How the workflow editor works](docs/custom-workflows.md)

## Licence

[Apache 2.0](LICENSE). Copyright 2026 the Wurstcase authors.

Wurstcase is independent. It is not made, endorsed or supported by Anthropic or OpenAI. Claude and Claude Code are trademarks of Anthropic; Codex and ChatGPT are trademarks of OpenAI. The products and people in the pictures are made up.
