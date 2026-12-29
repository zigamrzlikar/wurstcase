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

## Realistic pictures

Designs in votes and direction reviews are turned into realistic pictures. To make one, Wurstcase sends OpenAI a still of the drawn page and a short description. If a design in a vote changes a screen you already have, OpenAI gets a screenshot of that screen, and the drawn page only if it's needed to see where new parts go. With your own key this goes to OpenAI's image API. Without a key it goes through the Codex you're signed in to.

Turn off **Make realistic pictures** in **Settings → Agents** if they shouldn't leave your computer. A screenshot can show whatever was on the page when it was taken.

Your key is stored like the other tokens. The page never gets it back, and it's removed from error messages.

## What happens during a browser visit

When Wurstcase starts your dev server, it makes a temporary copy so the server can write its own files without changing your checkout. The copy includes your project's `.env` files. If you enter a URL for the visit, the persona opens that site directly.

By default, the browser blocks requests other than `GET`, `HEAD` and `OPTIONS`. It keeps the main page on the product's site, though the page can still load external resources. It also refuses to type email addresses that look real. Use a test address such as `ana@example.com`.

You can allow writes per project. [Testbeds](add-ons.md) allow writes so a persona can sign in and use a test account. The browser only allows those writes to the app and any local origins the testbed declares.

These rules apply to the browser. Your server can still write to a database or send an email while handling a read. Check your environment before you run the app.

## Isolated checks and retests

When Wurstcase checks a proposed change, it runs the project's scripts in a disposable copy. macOS allows local connections only. Linux uses `bubblewrap` for offline checks and doesn't support starting the changed app for a browser retest.

On Windows, Wurstcase uses Windows PowerShell and an AppContainer with no network capabilities. It copies Node and npm into the working folder. The browser reaches the app through a local relay. Wurstcase doesn't change your firewall or give the app access to other services running on your computer.

Use a Node installation that includes npm and install the project's dependencies before running checks. Scripts that depend on a global tool, a separate local database or a package download may fail inside the container.

## Marketing steps

No marketing step has a tool that posts, sends, schedules or buys. Steps that search the web don't get your code, your marketing brief, your rules, your budget or your project names. They do get the kind of product, one sentence about what it does, and who it is for. Steps that read your code don't get the web. The fact check and the ad policy check open web pages and see the text of the piece they check. What they read online is marked as outside text in the prompts.

The landing page check opens the address you entered. It follows redirects itself and refuses addresses on your own computer or network. It reads at most 2 MB of a page and waits 20 seconds.

Quotes from public pages are kept with their link and without the name of the person.

## What happens to requests and notes

Wurstcase marks imported ticket and customer text as outside input in prompts. It disables web search for the local agent implementing an outside request. The draft pull request links back to the source when available and leaves the original ticket body out of the description.

You choose which findings to send to Linear unless you enable automatic sending for a project.

If you connect a notes folder, Wurstcase updates `factory-overview.md`, `factory-launch-plan.md`, its marked section of `index.md` and its own entries in `log.md`. Keep your own notes in separate files. Wurstcase skips projects with repositories you've excluded in Settings.

The Wurstcase server listens on `127.0.0.1` and rejects requests from other sites. See [Connections, sign-in and data](setup.md) for where it stores your work and tokens.
