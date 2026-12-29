# Editions

Wurstcase on your computer is one edition of the same core: every step, the canvas, personas, evidence, approvals and results. Another edition can bring its own parts and use the core as it is, at a fixed version.

[server/edition.ts](../server/edition.ts) is the one place where the parts are put together.

| Part | What it does | On your computer | Tests any other one can run |
|---|---|---|---|
| `store` | Runs the queries of the records | SQLite, one file | `contracts/store` |
| `people` | Says who asks and what they may do | Always you | `test/borders.test.ts` tries every route |
| `agents` | Does the work of a step | Claude Code and Codex | `contracts/agents` |
| `jobs` | Hands out jobs, and starts work on a schedule | One process | `contracts/jobs` |
| `workshop` | Gets code, runs it, keeps files | Folders on your computer | `contracts/workshop` |
| `vault` | Keeps keys and tokens | Your keychain or keyring | None yet |

## Rules

- The core imports nothing from an edition built on it. A test checks that.
- Every route that changes something asks what the person may do. A new route that is not a `GET` needs somebody who may work. Add it to `MANAGE` in `server/index.ts` if only an admin should use it, and to `HERE` if it opens folders, programs or sign-ins of the computer.
- Queries are written once, in `server/store/records.ts`, and run on SQLite and on Postgres.
- Wrap what reads, changes and saves in `atomic`. Never wait for an agent or a program inside of it. Use `afterwards` for what may only start once everything is saved.
- Whatever a module remembers about a customer is kept with `perWorkspace`. A test looks for the ones that are not.
- Drawings of a vote are saved inside a unit of work, because their number comes from it. File storage that is slow would hold up that workspace meanwhile.
- Code of a repository runs in `workshop().room()` and nowhere else.

## Using the core from another repository

```bash
npm run build:package && npm pack
```

Install the package it makes, then start with your own parts:

```js
import { useEdition } from 'wurstcase/edition'
import { answers } from 'wurstcase/index'

useEdition({ name: 'mine', store, people, agents, jobs, vault, workshop, onThisComputer: false })
createServer(answers).listen(8080)
```

`postgres(pool)` in `wurstcase/store/postgres` takes a pool of the `pg` package. `postgresTables(role)` has the tables, for the owner of the database to create. Connect with a role that owns no tables: then the database itself keeps workspaces apart.

## Tests on Postgres

`npm test` starts a Postgres of its own in a throwaway folder when one is installed, and says that it skipped those tests when not. Set `FACTORY_TEST_POSTGRES_BIN` if its programs are in an unusual place.
