/** Puts an edition together: which database, who may ask, who works. This file has the one for your own computer. Other editions bring their own parts and use this core as it is. */
import { join } from 'node:path'
import { programs, useAgents, type Agents } from './agents/index.ts'
import { DATA_DIR } from './config.ts'
import { useStore } from './db.ts'
import { here, useJobs, type Jobs } from './jobs.ts'
import { onlyYou, usePeople, type People } from './people.ts'
import { setOnThisComputer } from './scope.ts'
import { sqlite } from './store/sqlite.ts'
import type { Sql } from './store/sql.ts'
import { keychain, useVault, type Vault } from './vault.ts'
import { folders, useWorkshop, type Workshop } from './workshop.ts'

export interface Edition {
  name: string
  store: Sql
  people: People
  agents: Agents
  jobs: Jobs
  vault: Vault
  workshop: Workshop
  /** Whether the person who asks sits at this computer, so its folders, programs and sign-ins are theirs. */
  onThisComputer: boolean
}
/** Before anything else is used. Without it, every part is the one for your own computer. */
export function useEdition(e: Edition) {
  useStore(e.store); usePeople(e.people); useAgents(e.agents); useJobs(e.jobs); useVault(e.vault); useWorkshop(e.workshop)
  setOnThisComputer(e.onThisComputer)
}

/** Everything on this computer, for the one person who sits at it. */
export const local = (): Edition => ({ name: 'local', store: sqlite(join(DATA_DIR, 'factory.db')), people: onlyYou, agents: programs, jobs: here(), vault: keychain, workshop: folders(), onThisComputer: true })
