# Add-ons

Say six people have asked for the same feature through your support desk. I'd want that to count when I look at the backlog. I'd also like to see whether someone on the free plan can already do what they're asking for.

A **source** brings those requests into Wurstcase. A **testbed** gives a persona a copy of the app and an account on the plan you want to try. You can use either one on its own.

Put a `.ts`, `.js` or `.mjs` file in the `addons` folder inside your [data folder](setup.md#where-things-are-kept). That's usually `~/.wurstcase/addons` or `data/addons`. Each file exports a default function that receives a kit of helpers and returns a `source`, a `testbed` or both.

Restart Wurstcase to load the file. If it fails to load, Wurstcase skips it and shows the error in Settings.

**Add-ons run with your permissions.** Only install code you've written or reviewed.

## A source: a tool that requests come from

If your support desk already serves a JSON list of items with titles, try **Settings → Connections → Another tool** first. An add-on is useful when the response needs a little work.

For example, this fictional desk groups requests by topic. Each topic has a stable ID and a count of the people who asked for it.

```js
export default () => ({
  source: {
    type: 'desk', label: 'Desk', path: '/api/topics',
    at: 'https://desk.example.com', url: 'Your support desk address',
    key: 'Access token', hint: 'Create a token in Desk settings.',
    async read(feed, ask, { get, text, kindOf }) {
      const url = new URL(feed.url)
      url.searchParams.set('q', ask.filter)
      const { topics } = await get(url.href, {
        headers: { authorization: `Bearer ${feed.token}` },
      })
      return topics.slice(0, ask.most).map(topic => ({
        key: text(topic.id, 100), title: topic.title, text: topic.body,
        kind: kindOf(topic.type), severity: 'medium', url: topic.link,
        state: null, people: topic.people,
      }))
    },
  },
})
```

Add **Desk** in **Settings → Connections → Another tool**, then choose it in **Bring in requests**. Wurstcase uses the topic ID to update an existing request on the next run. The number of people who asked for it counts towards the evidence score.

The `get` helper refuses redirects so it won't forward your token to a new address. Wurstcase marks imported text as outside input in prompts. By default, requests wait for you to keep them, approve them on a shortlist or choose a design. The **Implement** step lets you change that.

## A testbed: a copy of your product that personas sign in to

This example assumes the `shop-web` dev server creates a test account from the three `SEED_*` variables, uses a disposable database and simulates payments. Your app needs to handle that part. Use the repository's folder name for `repo`.

```js
export default kit => ({
  testbed: {
    repo: 'shop-web',
    tiers: [{ id: 'free', label: 'Free' }, { id: 'pro', label: 'Pro' }],
    async start({ code, project, runId, person, tier, signal }) {
      const src = code('shop-web')
      const packages = kit.installed(project, 'shop-web', src)
      const dir = await kit.cleanCopy(src, runId, packages)
      const login = kit.account(person.name)
      try {
        const dev = await kit.startDev('npm run dev', dir, signal, {
          offline: true,
          env: { SEED_PLAN: tier, SEED_EMAIL: login.email, SEED_PASSWORD: login.password },
        })
        return {
          url: dev.url, origins: [], login,
          signIn: 'Sign in with the account you were given.',
          limits: 'Payments are simulated.',
          stop() {
            dev.stop()
            kit.removeCopies(runId)
          },
        }
      } catch (error) {
        kit.removeCopies(runId)
        throw error
      }
    },
  },
})
```

`cleanCopy` skips top-level `.env` files. Exclude any other private files or local databases your app keeps in the repository. With `offline: true`, the dev server gets a minimal environment. On macOS it can reach local services. On Windows, run your stand-ins inside the [same isolated app](safety.md#isolated-checks-and-retests). A database running separately on the host won't be reachable.

The persona can submit forms and gets the login details in its prompt. Use a fresh test account for each visit. If your app also calls a local API, add its origin to `origins`.

The kit includes [helpers for copying projects](../server/testbeds/copy.ts) and [stand-ins for sign-in and language models](../server/testbeds/standin.ts). See the [add-on types](../server/addons.ts) and [testbed types](../server/testbeds/index.ts) for the full interfaces.
