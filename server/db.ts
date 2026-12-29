/** The records of the factory. They are in a file on this computer, unless the edition put them on another database. */
import { join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { recordsOn } from './store/records.ts'
import type { Sql } from './store/sql.ts'
import { sqlite } from './store/sqlite.ts'

let store: Sql | null = null
/** Before the first record is read. Another edition brings its own database. */
export function useStore(s: Sql) { if (store) throw new Error('The records are open already'); store = s }
const at = () => store ??= sqlite(join(DATA_DIR, 'factory.db'))
/** For tables an edition adds itself. The core asks through the records below. */
export const sql: Sql = { get dialect() { return at().dialect }, all: (t, v) => at().all(t, v), run: (t, v) => at().run(t, v), atomic: fn => at().atomic(fn), close: () => at().close() }

/** Reads, changes and saves without anybody in between. Keep it short: nothing that waits for an agent, a program or the network. */
export const atomic = sql.atomic
export const { projects, runs, flows, pains, findings, ballots, directions, desks, pieces, decisions, settings } = recordsOn(sql)
export { bus, defaultConfig, fingerprint, mayTurn, tell, type NewFinding } from './store/records.ts'
export { afterwards } from './store/sql.ts'
