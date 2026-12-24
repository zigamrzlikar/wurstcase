# Custom workflows

In the [demo](../README.md#try-the-demo), someone asks Crumbline to let them order bread for the whole week. The competitor research suggests a button to repeat the last order.

I'd be tempted to merge those two tickets. Then again, if I asked to sort out the week's bread on Sunday, I'd be a bit annoyed to find out I still had to order it every morning.

I'd keep both requests in the backlog. For the weekly order, I'd ask a persona to buy a loaf for each weekday using the app as it stands. Then I'd have something to compare the new version with.

## Decisions

### How much do you want Wurstcase to do?

Each project starts with a suggested workflow. Open **Presets** to change either half. You can keep the suggested **Discover** steps and choose how far **Build** goes.

- **By hand** leaves you with a ranked backlog. When you're ready, click **Build** on the item you want.
- **Approve, then build** picks up to five eligible items from the backlog. Tick the ones you want to go ahead with. **Not now** stops that branch and leaves the items in the backlog.
- **A way for each type** gives bugs, features and design changes different steps. You can edit any of them.

### Which requests make the list?

**Bring in requests** adds issues from GitHub, Linear, Jira or [another source](add-ons.md) to the same backlog as the things Wurstcase found. You can keep a source in the backlog and exclude it from automatic selection. If you merge a GitHub issue with a finding, either source can still qualify the item.

**Pick findings** starts at the top of the backlog and applies your filters. You can limit it to small jobs, for instance, or ask an agent to pick and explain its choices.

If you want to review the shortlist, put **Approve what gets built** *after* **Pick findings**. Put it before and you're agreeing to run the next step without seeing the list.

By default, an imported request waits until you keep it, approve it on the shortlist or choose a design for it. You can change that with **Build requests from outside without asking me** under **Implement**. Wurstcase marks outside text as data in agent prompts and skips imported requests when it automatically sends findings to Linear.

### What happens to the items you pick?

Choose **A way for each type** and Wurstcase sorts the shortlist into four groups.

| Item | Before anyone writes code | After the change |
| --- | --- | --- |
| Bug | Personas try to reproduce it. The agent checks the report and works out what should have happened. | An independent persona tries the fix. |
| Feature or gap | A persona tries the task as it works today. An agent proposes a change, you vote on the design and an independent persona reviews it. | A persona tries both versions and compares them. |
| UI or UX | You vote on the design. | A persona tries the winning design in the app. |
| Other | The item goes straight to **Implement**. | A persona tries the change. |

An independent persona is one who neither reported the problem nor took part in the earlier attempt. If everyone's had a go, Wurstcase creates a new persona. For a product with no web page, such as a native iPhone app, personas can follow the code. A retest or comparison reports **Could not tell** if it can't open the app.

A design vote shows two static previews at a time, with scripts and network access disabled. The winner goes up against the next design until you reach the limit or click **Use this one, stop comparing**. The agent gets the winning design along with what the earlier steps found.

### When should it stop?

You can pause for a few hours, wait until a particular time on this computer or limit how many changes can be waiting for review. A pause survives a restart and you can end it early.

Approving an item and approving its [implementation plan](guide.md#a-plan-before-code) are separate decisions. The first is whether you want the change. The second is whether you're happy with how the agent intends to make it.

A local agent works in a separate clone and Wurstcase runs the [project checks](guide.md#from-a-finding-to-a-fix). If you choose Claude Code on the web, Wurstcase asks it to run the checks and looks for a marker in the pull request description. Both routes aim for a draft pull request. You decide whether to merge it.

**Send a message** can notify you on this computer, in Slack or Discord, or via a webhook. Wurstcase stores webhook addresses in the macOS Keychain or Linux keyring. Without a Linux keyring it uses a file readable only by your user account.

### If you're working on the editor

- Moving a step changes `config.places`. You keep the suggested workflow. **Tidy up** restores the automatic layout. Older canvases with Build on a separate row move that whole section after the findings.
- You can leave a step marked **Not connected** while you work on it. It won't run with the workflow. At least one step must connect to the project or the backlog.
- Saved workflows still call the backlog `linear`. Findings, Linear and any **Bring in requests** step at the end of a Discover branch feed into it. Build waits for the earlier steps to finish or be skipped. Only a decision can loop back. Source exclusions live in `config.skips`, separate from the suggested workflow.
- Steps pass selected items along their links. A trial can filter out reports nobody reproduced, and a review can drop a suggestion. A step with no selection upstream uses its own settings. The agent gets the earlier work from `Finding.work`.
- [`server/fields.ts`](../server/fields.ts) defines the settings the editor displays, the server validates and each job reads. When adding a step, check its fields, the job that runs it and its icon.

## Left out on purpose

You can have several people vote on the same computer. Wurstcase listens on localhost, so sending someone the link in Slack won't let them vote from their own laptop.
