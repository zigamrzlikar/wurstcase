/** Whose records the code that runs now may touch. Locally there is one workspace, so nobody has to name it. */
import { AsyncLocalStorage } from 'node:async_hooks'

export const LOCAL = 'local'
const scope = new AsyncLocalStorage<string>()
/** Everything `fn` starts belongs to this workspace, also what it leaves running. */
export const inWorkspace = <T>(id: string, fn: () => T): T => scope.run(id, fn)
export const workspace = (): string | null => scope.getStore() ?? null

/** Something kept in memory, apart for every workspace. Anything a module remembers about a customer has to be kept like this. */
export function perWorkspace<T>(make: () => T): () => T {
  const all = new Map<string, T>()
  return () => { const w = workspace() ?? LOCAL; if (!all.has(w)) all.set(w, make()); return all.get(w)! }
}

let here = true
/** Whether whoever asks sits at this computer, so its folders, programs and sign-ins are theirs. */
export const onThisComputer = () => here
export const setOnThisComputer = (yes: boolean) => { here = yes }
