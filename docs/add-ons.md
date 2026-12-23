# Add-ons

An add-on is a file of your own in the `addons` folder next to the factory's data (`~/.wurstcase/addons`, or `data/addons` in a clone that keeps its state there). It is for what belongs to you and not to the factory. Files end in `.ts`, `.js` or `.mjs`, and load when the factory starts. One that breaks is named in Settings and left out.

An add-on runs with your rights, like any program you start. Only use ones you wrote or have read.

Each file exports a function that gets a kit of helpers and returns a `testbed`, a `source`, or both.

## A source: a tool that requests come from

```ts
export default () => ({ source: {
  type: 'desk', label: 'Desk', path: '/api/topics',
  // For the form in Settings.
  at: 'https://…', url: 'The address of your desk', key: 'Access token', hint: 'Made in Desk under Settings.',
  async read(feed, ask, { get, text, kindOf }) {
    const b = await get(`${feed.url}?q=${encodeURIComponent(ask.filter)}`, { headers: { authorization: `Bearer ${feed.token}` } })
    return b.topics.slice(0, ask.most).map(t => ({
      key: text(t.id, 100), title: t.title, text: t.body, kind: kindOf(t.type), severity: 'medium', url: t.link, state: null,
    }))
  },
} })
```

`get` never follows redirects, so a token cannot end up somewhere else. What comes back is treated as text from outsiders: it is marked as data in every prompt, and nothing is built from it until you say yes.

## A testbed: a copy of your product that personas sign in to

```ts
export default kit => ({ testbed: {
  repo: 'shop-web', // the name of the repository's folder
  tiers: [{ id: 'free', label: 'Free' }, { id: 'pro', label: 'Pro' }],
  async start({ code, tier, signal }) {
    const login = { email: 'ana@example.com', password: 'made-up' }
    const dev = await kit.startDev('npm run dev', code('shop-web'), signal, { offline: true, env: { SEED_PLAN: tier } })
    return { url: dev.url, origins: [], login, signIn: 'Sign in with the account you were given.', limits: 'Payments are not real here.', stop: dev.stop }
  },
} })
```

`offline: true` starts the program without network access and with a clean environment, so none of your keys reach it. Serving a copy this way works on macOS only for now.

The kit also has stand-ins for a sign-in service and a language model, and helpers to copy a project. See `server/testbeds/copy.ts` and `server/testbeds/standin.ts`; types are in `server/addons.ts` and `server/testbeds/index.ts`.
