# Connections, sign-in and data

I'd start with one project and leave the integrations alone for the first run. Once you've seen what Wurstcase thinks you should build, bring in the things people have actually asked for and see how the order changes.

## Connect your tools

Open **Settings → Connections**. You can use any of these independently.

| Tool | What it's for | How to connect it |
| --- | --- | --- |
| GitHub | Bring issues into the backlog and open draft pull requests. | Install [`gh`](https://cli.github.com). If you're already signed in, you're done. Otherwise, click **Sign in with GitHub** and enter the code on GitHub. |
| Linear | Bring in issues and send findings back to your team. | Click **Sign in with Linear**. If prompted, open the prefilled form, create the app and paste its client ID into Wurstcase. You can also choose **Use a key** and paste a personal API key. Pick a team in each project's Linear step. |
| Jira Cloud | Bring issues into the backlog. | Open **Another tool → Jira**. Enter your site address, the email you use for Jira and an API token. Click **Try it and add**. |

To see the requests in your backlog, add **Bring in requests** to the project's workflow and choose the source. You can also bring them in from **Build**.

If you change `FACTORY_PORT`, check the callback URL in your Linear app. It needs to match `http://localhost:<port>/oauth/linear`. You can set `FACTORY_LINEAR_CLIENT` to your own app's client ID or use a personal API key instead.

## Your subscription and your sign-in

Sign in to Claude Code or Codex the way you normally would. Wurstcase starts the command-line tool you installed. You don't need a Wurstcase account or a separate copy of your agent's credentials.

A job uses the same allowance as work you give the agent yourself. If Wurstcase detects API billing, it waits until you enable **Allow API billing** in **Settings → Agents**. To use your subscription instead, remove the API key from the environment and sign in with your plan.

Scheduled jobs are off by default. Under **Settings → Limits**, you can turn them on and choose when to stop scheduling. The default is 70% of your weekly allowance. Wurstcase can only apply that limit when the agent reports current usage.

### Realistic pictures

Wurstcase shows drawn designs as realistic pictures. Claude can't make images, so OpenAI's models do.

- **With your own key.** Open **Settings → Agents → Realistic pictures**, choose **Use your OpenAI key** and paste it. OpenAI bills each picture to your account and may ask you to verify your organisation first. The cost is added to the job.
- **Without a key.** Codex makes them if you've signed in with a ChatGPT plan that includes image generation. Pictures use up your Codex limits faster than text does.
- **With neither.** You see the page as the agent drew it. You can make the pictures later from the vote or the review.

Check the terms for your [Claude Code](https://code.claude.com/docs/en/legal-and-compliance) or [Codex](https://learn.chatgpt.com/docs/auth) plan before scheduling regular runs.

## Where things are kept

Wurstcase stores your projects, findings, plans and screenshots in `~/.wurstcase`. If your checkout already has a `data/factory.db` file, it keeps using `data/`. Set `FACTORY_DATA` to choose another folder and `FACTORY_PORT` to change the default port of `4400`.

Wurstcase stores connection tokens in the macOS Keychain or the Linux keyring. On Windows, it encrypts `secrets.json` for your Windows account using DPAPI. If you tried an earlier version on Windows, Wurstcase encrypts the old file the next time it accesses a token.

On Linux without a usable `secret-tool` and D-Bus session, `secrets.json` is a plain text file with permissions set to `0600`. Keep the data folder out of Git on every platform.

See [Safety](safety.md) for what your agent and connected services receive.

## Notifications on a Mac

Wurstcase offers to turn on notifications once you have a project. You can also do it under **Settings → Messages**. It builds a small app in `~/Library/Application Support/Wurstcase` and macOS asks whether Wurstcase may send notifications. Choose **Allow**. A click on a notification then opens the item it's about.

macOS asks only once. If you said no, **Settings → Messages** has a button that opens the right page in System Settings.

Building the app takes a few seconds and needs Apple's command line tools (`xcode-select --install`). Without them, notifications come from Script Editor and show the address as text.

## Start it at login

Run `npm run autostart` to start Wurstcase at login and restart it if it crashes. Run `npm run autostart -- off` to turn that off. Starting Wurstcase at login leaves your scheduling settings alone.

On Windows this creates a Task Scheduler entry for your account. Run the command from the checkout you want to use at login.
