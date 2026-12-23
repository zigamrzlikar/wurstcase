# Safety

What the agents, the personas and the factory itself may do.

- **Claude Code** jobs run `claude -p --restricted`: no shell, reads only inside the project. **Codex** reads files with commands, so its jobs run in its own sandbox: no network for commands, the project and system programs only, though temporary folders can be read too. Your own plugins, hooks and settings stay out of both.
- Only a fix can write files, inside its own clone, and it may not change packages, CI, deployment or environment files. `.env` and key files are denied.
- An agent reads your code and sends what it reads to its provider, as when you use it yourself.
- Personas run the project from a temporary copy, so dev servers cannot write into the project folder. The copy uses the project's own `.env`.
- The persona browser stays on the product's site and blocks every request that is not a read, unless you allow writes for that project. This covers requests from the page, not what the product's server does by itself while handling a read.
- The persona browser refuses to type an email address that could belong to a real person. Only made-up ones, such as those under example.com, get through.
- The server listens on 127.0.0.1 and refuses requests from other sites.
- Findings go to Linear one by one when you send them, unless you turn on automatic sending for a project.
- Text from customers and tickets is marked as data in every prompt, never reaches an implementing agent that can search the web, and is not copied into pull requests.
- Notes written by people are never edited. The factory owns `factory-overview.md` and `factory-launch-plan.md`, a marked block in `index.md`, and its `log.md` entries. Repositories you keep out in Settings are never written there.
