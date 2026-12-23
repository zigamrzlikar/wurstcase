# Connections, sign-in and data

## Connect your tools

Settings, Connections has one line for each tool. None is needed to start.

| Tool | How you connect it |
| --- | --- |
| GitHub | **Sign in** shows a code to enter on GitHub. It needs [`gh`](https://cli.github.com), which keeps the sign-in. If `gh` is signed in already, there is nothing to do. |
| Linear | **Sign in** opens Linear, where you allow it. The first time you may be asked to create the app there: the form is filled in, and you copy its client ID back. A personal API key works too. |
| Jira | An API token. Atlassian's own sign-in needs a secret, and an open source program has no place to hide one. |

Linear returns only to the address its app was made for, so with another `FACTORY_PORT` you need an app of your own (`FACTORY_LINEAR_CLIENT`) or a key.

## Your subscription and your sign-in

- For the agent, the factory has no sign-in of its own. It starts the agent's official program as you installed it. It never reads, stores or passes on your credentials.
- If the agent would bill an API account, no job starts until you allow that in Settings.
- Jobs count towards your plan's limits like your own work. Scheduled jobs are off until you turn them on, and wait once 70% of the weekly allowance is used.
- You use the agent under your own agreement with its provider. Plans are meant for ordinary, individual use, so read the terms before you leave many jobs running: [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), [Codex](https://learn.chatgpt.com/docs/auth). Those rules can change.

## Where things are kept

State is in `data/` when you run from a clone that already has it there, and otherwise in `~/.wurstcase`. `FACTORY_DATA` picks another folder and `FACTORY_PORT` another port. Tokens are in the macOS Keychain or the Linux keyring. Without a keyring they go to a file in the data folder that only you can read.

## Start it at login

`npm run autostart` starts the factory at login and keeps it running; `npm run autostart -- off` undoes that.
