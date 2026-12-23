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
  <a href="#try-it-in-a-minute">Try it</a> · <a href="#how-it-goes">How it goes</a> · <a href="#what-it-does">What it does</a> · <a href="#what-stays-with-you">Safety</a> · <a href="docs/guide.md">Guide</a>
</p>

Wurstcase is a sausage factory for software. Put a project in, and it reads the code, sends made-up people through the product in a real browser, studies the competition and judges the design. What it finds becomes one ranked backlog. You choose what is worth doing, an agent builds it, and you get a draft pull request.

It works with **Claude Code** or **Codex** on your own subscription. There is no account to make and no API key to pay for.

## Try it in a minute

Look around first, with three made-up projects. No agent is needed and nothing runs:

```bash
git clone https://github.com/zigamrzlikar/wurstcase.git && cd wurstcase
npm install && npm run demo
```

Then open http://localhost:4401. When you want it for your own projects:

```bash
npm start
```

Open http://localhost:4400. The first page is an empty workflow, and each node you set up offers the next ones: who does the work, where your projects are, and which of them go in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/setup-dark.webp">
  <img alt="The first page: Claude Code is chosen, a projects folder is connected, and three projects are offered" src="assets/readme/setup-light.webp">
</picture>

**You need** [Node.js](https://nodejs.org) 23.6 or newer, Git, and one of these agents, installed and signed in:

| Agent | Sign in with | Open a finished job in |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs) | Your Claude plan | The Claude app or a terminal |
| [Codex](https://developers.openai.com/codex/cli) | Your ChatGPT plan | The ChatGPT app or a terminal |

It runs on macOS and Linux. On Windows use WSL, which has not been tried yet.

> [!TIP]
> A first run reads the whole project and does a good deal of work. Start with one project to see how much of your plan it uses.

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## How it goes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/flow-dark.webp">
  <img alt="Your projects and requests go into Discover, which reads the code, sends personas, studies rivals and judges the design. Then Build: you choose, an agent plans, you approve, the agent builds, a persona retries, and you merge." src="assets/readme/flow-light.webp">
</picture>

The steps with a solid background are yours. The rest can run while you do something better.

### The life of one finding

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/finding-dark.webp">
  <img alt="Nina loses the basket at the checkout. Proof repeats the steps. You keep the finding. An agent fixes it and the tests run. A draft pull request opens on GitHub. Nina tries again and can pay. You merge it." src="assets/readme/finding-light.webp">
</picture>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## What it does

### Sends people who are not you

Personas open your product in a browser, on a desktop or a phone, and try to reach a goal. You see every step, what they thought, and where they gave up.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/persona-dark.webp">
  <img alt="A visit by Nina, who wanted to order bread and gave up, with a picture of every step" src="assets/readme/persona-light.webp">
</picture>

### Draws the work, so you can change it

Every project is a workflow. Add steps, repeat them, let a decision split the way, or begin with a preset from "Quick look" to "Everything".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/building-dark.webp">
  <img alt="The build half of a workflow: findings are picked and approved, one agent is at work, one waits and one has opened a draft pull request" src="assets/readme/building-light.webp">
</picture>

### Puts everything in one order

Findings, GitHub issues, Linear and other requests share one backlog. Each has a score for impact, evidence and effort, and a click says why.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/backlog-dark.webp">
  <img alt="A ranked backlog of findings and requests from three projects" src="assets/readme/backlog-light.webp">
</picture>

### Waits for you where it matters

An agent writes a plan before it builds. Small ones go on, medium and large ones wait for your yes. The Build page shows what needs you first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/build-dark.webp">
  <img alt="The Build page: one change to review, two plans to approve and three new requests at the top" src="assets/readme/build-light.webp">
</picture>

<details>
<summary><b>More pictures:</b> all projects, rivals, and a product that is just beginning</summary>

<br>

**All projects at a glance**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/projects-dark.webp">
  <img alt="Three projects with what works, what personas said, findings and what is being built" src="assets/readme/projects-light.webp">
</picture>

**Where you stand against rivals**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/rivals-dark.webp">
  <img alt="A comparison with three rivals: what customers expect and who has it" src="assets/readme/rivals-light.webp">
</picture>

**An early product gets its missing core first**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/core-dark.webp">
  <img alt="The missing core features of an early product, in the order to build them" src="assets/readme/core-light.webp">
</picture>

</details>

<p align="center"><img alt="" src="assets/readme/links-light.webp" width="260"></p>

## What stays with you

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/privacy-dark.webp">
  <img alt="On your computer stay your code, findings and plans, persona visits, sign-ins, fixes and the page itself. What the agent reads goes to its provider, research goes to the web, and draft pull requests and issues go where you send them." src="assets/readme/privacy-light.webp">
</picture>

- **Nothing is merged for you**, and scheduled jobs are off until you turn them on.
- **Your folders are not touched.** Fixes are made in a clone, and one that breaks the project's own checks does not become a pull request.
- **The factory never sees your agent's sign-in.** It starts the official program as you installed it.
- **An agent with an API key does not start** until you allow it, so there is no surprise bill.
- **Jobs count towards your plan's limits**, like your own work. Plans are meant for ordinary, individual use, so read the terms before you leave many jobs running: [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), [Codex](https://learn.chatgpt.com/docs/auth). Those rules can change.

Read [Safety](docs/safety.md) for what each agent and persona may do.

## Read more

| | |
| --- | --- |
| [Guide](docs/guide.md) | Every step, workflows, presets, evidence, plans and personas |
| [Connections and data](docs/setup.md) | GitHub, Linear and Jira, subscriptions, and where things are kept |
| [Add-ons](docs/add-ons.md) | Let personas sign in to your product, or bring in requests from your own tool |
| [Custom workflows](docs/custom-workflows.md) | Why the workflow editor works the way it does |
| [Contributing](CONTRIBUTING.md) | Set it up, run the tests, and find your way in the code |

## How finished is it?

This is version 0.1. It was made on macOS, and the tests run on macOS and Linux. Plans before code are the newest part and have had little real use, so read what an agent built before you merge it. [Tell us](https://github.com/zigamrzlikar/wurstcase/issues) what breaks.

## Licence

[Apache 2.0](LICENSE). Copyright 2026 the Wurstcase authors.

Wurstcase is independent. It is not made, endorsed or supported by Anthropic or OpenAI. Claude and Claude Code are trademarks of Anthropic; Codex and ChatGPT are trademarks of OpenAI. The products and people in the pictures are made up.
