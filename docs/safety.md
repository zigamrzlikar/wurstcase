# Safety

Before I point Wurstcase at a project, I check two things. Am I happy for my coding agent to read this code? And which database does the app connect to when I run it locally?

The second one is easy to overlook. A copy of your checkout can still be pointing at your production database.

## What the agent can read and change

Wurstcase runs on your computer. **The agent sends what it reads to its provider**, including code and any customer requests you ask it to work on. Research steps can also search the web.

For local jobs, Wurstcase limits the tools each agent gets.

- **Claude Code** runs with `claude -p --restricted`. It can read the project folders you give it and has no shell.
- **Codex** uses commands to read files. Its sandbox blocks network access for those commands and limits reads to the project, system files and some temporary folders.
- Wurstcase keeps your personal hooks, plugins and settings out of these jobs. It blocks access to `.env` files and common key and credential files. A secret you've pasted into source code is still part of the code.

Only a local implementation job gets to edit code. It works in a separate clone. Wurstcase rejects changes to protected files such as package manifests, lockfiles, CI configuration, deployment settings and environment files. [The file checks](../server/fix.ts) list the exact patterns.

If you choose Claude Code on the web, Wurstcase hands the task to a remote session that works from GitHub. The local sandbox described above only covers jobs on your computer.

**Wurstcase never merges a pull request.** Read the diff and the check results before you do.

## What happens during a browser visit

When Wurstcase starts your dev server, it makes a temporary copy so the server can write its own files without changing your checkout. The copy includes your project's `.env` files. If you enter a URL for the visit, the persona opens that site directly.

By default, the browser blocks requests other than `GET`, `HEAD` and `OPTIONS`. It keeps the main page on the product's site, though the page can still load external resources. It also refuses to type email addresses that look real. Use a test address such as `ana@example.com`.

You can allow writes per project. [Testbeds](add-ons.md) allow writes so a persona can sign in and use a test account. The browser only allows those writes to the app and any local origins the testbed declares.

These rules apply to the browser. Your server can still write to a database or send an email while handling a read. Check your environment before you run the app.

## Isolated checks and retests

When Wurstcase checks a proposed change, it runs the project's scripts in a disposable copy. macOS allows local connections only. Linux uses `bubblewrap` for offline checks and doesn't support starting the changed app for a browser retest.

On Windows, Wurstcase uses Windows PowerShell and an AppContainer with no network capabilities. It copies Node and npm into the working folder. The browser reaches the app through a local relay. Wurstcase doesn't change your firewall or give the app access to other services running on your computer.

Use a Node installation that includes npm and install the project's dependencies before running checks. Scripts that depend on a global tool, a separate local database or a package download may fail inside the container.

## What happens to requests and notes

Wurstcase marks imported ticket and customer text as outside input in prompts. It disables web search for the local agent implementing an outside request. The draft pull request links back to the source when available and leaves the original ticket body out of the description.

You choose which findings to send to Linear unless you enable automatic sending for a project.

If you connect a notes folder, Wurstcase updates `factory-overview.md`, `factory-launch-plan.md`, its marked section of `index.md` and its own entries in `log.md`. Keep your own notes in separate files. Wurstcase skips projects with repositories you've excluded in Settings.

The Wurstcase server listens on `127.0.0.1` and rejects requests from other sites. See [Connections, sign-in and data](setup.md) for where it stores your work and tokens.
