<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/banner-dark.webp">
  <img alt="Wurstcase finds the worst case before your users do. A factory for your software projects that runs on your computer, with the coding agent you already pay for." src="assets/readme/banner-light.webp">
</picture>

<p align="center">
  <a href="https://github.com/zigamrzlikar/wurstcase/actions/workflows/check.yml"><img alt="Checks" src="https://github.com/zigamrzlikar/wurstcase/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Apache 2.0 licence" src="https://img.shields.io/badge/licence-Apache_2.0-cf4419"></a>
  <img alt="Node 23.6 or newer" src="https://img.shields.io/badge/node-23.6%2B-cf4419">
  <img alt="macOS and Linux" src="https://img.shields.io/badge/macOS_%7C_Linux-cf4419">
</p>

<p align="center">
  <a href="#try-it-first">Try it</a> · <a href="#how-it-works">How it works</a> · <a href="#what-you-get">What you get</a> · <a href="#what-it-wont-do-behind-your-back">Safety</a> · <a href="docs/guide.md">Guide</a>
</p>

You can't properly test your own product. You built it, so you know where to click.

I have many projects and wanted one place that tells me what's wrong with them, so I built a sausage factory. You put a project in. It reads the code, sends made-up people through your product in a real browser, looks at your competitors and has opinions about your design. Everything it finds ends up in one ranked list.

You pick what's worth fixing, an agent fixes it and you get a draft pull request.

It runs on your computer with **Claude Code** or **Codex**, on the subscription you already pay for. You don't need an account or an API key.

## Try it first

The demo has three made-up projects and never starts an agent, so you can click around without using any of your plan:

```bash
git clone https://github.com/zigamrzlikar/wurstcase.git && cd wurstcase
npm install && npm run demo
```

It opens on http://localhost:4401. If you like it, start the real thing:

```bash
npm start
```

That one is on http://localhost:4400. The setup is a workflow too: pick who does the work, show it where your projects are and choose which ones go in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/setup-dark.webp">
  <img alt="The first page: Claude Code is chosen, a projects folder is connected, and three projects are offered" src="assets/readme/setup-light.webp">
</picture>

You need [Node.js](https://nodejs.org) 23.6 or newer, Git, and one of these two installed and signed in:

| Agent | Sign in with | Open a finished job in |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs) | Your Claude plan | The Claude app or a terminal |
| [Codex](https://developers.openai.com/codex/cli) | Your ChatGPT plan | The ChatGPT app or a terminal |

It works on macOS and Linux. On Windows it might work through WSL, but I haven't tried it.

> [!TIP]
> Start with one project. The first run reads all of it and you'll want to see how much of your plan that eats before you add the rest.

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/flow-dark.webp">
  <img alt="Your projects and requests go into Discover, which reads the code, sends personas, studies rivals and judges the design. Then Build: you choose, an agent plans, you approve, the agent builds, a persona retries, and you merge." src="assets/readme/flow-light.webp">
</picture>

The boxes with a solid background are yours. The rest runs while you do something else.

Here is what happens to one bug. Nina is made up, the basket is made up, but this is the path a real one takes:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/finding-dark.webp">
  <img alt="Nina loses the basket at the checkout. Proof repeats the steps. You keep the finding. An agent fixes it and the tests run. A draft pull request opens on GitHub. Nina tries again and can pay. You merge it." src="assets/readme/finding-light.webp">
</picture>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## What you get

### People who have never seen your app

Each persona gets a goal and a browser, on desktop or on a phone. They try to get there and sometimes they give up. You see every step, what they were thinking and where you lost them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/persona-dark.webp">
  <img alt="A visit by Nina, who wanted to order bread and gave up, with a picture of every step" src="assets/readme/persona-light.webp">
</picture>

### A workflow you can take apart

Every project gets its own. Add steps, repeat them, let a decision send the work one way or the other. If you don't want to build one, there are presets from "Quick look" to "Everything".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/building-dark.webp">
  <img alt="The build half of a workflow: findings are picked and approved, one agent is at work, one waits and one has opened a draft pull request" src="assets/readme/building-light.webp">
</picture>

### One list instead of five

Findings, GitHub issues, Linear and your own requests go in the same backlog. Each one is scored on impact, evidence and effort. If you think the score is wrong, click it and it shows you how it got there.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/backlog-dark.webp">
  <img alt="A ranked backlog of findings and requests from three projects" src="assets/readme/backlog-light.webp">
</picture>

### A plan before any code

The agent writes a plan first. Small ones go straight to building, medium and large ones wait until you say yes. Whatever needs you is at the top of the Build page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/build-dark.webp">
  <img alt="The Build page: one change to review, two plans to approve and three new requests at the top" src="assets/readme/build-light.webp">
</picture>

<details>
<summary>More pictures: all projects, competitors and a product that barely exists yet</summary>

<br>

All your projects on one page:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/projects-dark.webp">
  <img alt="Three projects with what works, what personas said, findings and what is being built" src="assets/readme/projects-light.webp">
</picture>

What your competitors have and you don't:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/rivals-dark.webp">
  <img alt="A comparison with three rivals: what customers expect and who has it" src="assets/readme/rivals-light.webp">
</picture>

If a product is still very early, there's no point in polishing it. The factory tells you which core features are missing and what to build first:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/core-dark.webp">
  <img alt="The missing core features of an early product, in the order to build them" src="assets/readme/core-light.webp">
</picture>

</details>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## What it won't do behind your back

I wouldn't let agents loose on my production code, so the factory doesn't either. It never merges anything. You do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/privacy-dark.webp">
  <img alt="On your computer stay your code, findings and plans, persona visits, sign-ins, fixes and the page itself. What the agent reads goes to its provider, research goes to the web, and draft pull requests and issues go where you send them." src="assets/readme/privacy-light.webp">
</picture>

- It doesn't touch your folders. Fixes are made in a clone, and one that breaks the project's own checks does not become a pull request.
- It never sees your agent's sign-in. It starts the official program you already have installed.
- If your agent is set up with an API key, it won't start until you allow it. Nobody likes a surprise bill.
- Scheduled jobs are off until you turn them on.

Jobs count towards your plan's limits, same as your own work. Plans are meant for ordinary, individual use and the rules can change, so read them before you leave a lot of jobs running: [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), [Codex](https://learn.chatgpt.com/docs/auth).

What each agent and persona is allowed to do is in [Safety](docs/safety.md).

## How finished is it?

Not very. This is version 0.1 and I'd rather ship it now than keep polishing it.

I made it on a Mac, and the tests run on macOS and Linux. Plans before code are the newest part and haven't had much real use, so read what the agent built before you merge it. When something breaks, [open an issue](https://github.com/zigamrzlikar/wurstcase/issues).

## The rest of the docs

- [Guide](docs/guide.md): every step, workflows, presets, plans and personas
- [Connections and data](docs/setup.md): GitHub, Linear, Jira, subscriptions and where your data is
- [Add-ons](docs/add-ons.md): let personas sign in to your product, or bring in requests from your own tool
- [Custom workflows](docs/custom-workflows.md): why the workflow editor works the way it does
- [Contributing](CONTRIBUTING.md): how to run it, test it and find your way around the code

## Licence

[Apache 2.0](LICENSE). Copyright 2026 the Wurstcase authors.

Wurstcase is independent. It is not made, endorsed or supported by Anthropic or OpenAI. Claude and Claude Code are trademarks of Anthropic; Codex and ChatGPT are trademarks of OpenAI. The products and people in the pictures are made up.
