/** Lists, one after the other, for when looking at one of them has to wait for the records. */
type Fn<T, R> = (x: T, i: number) => R | Promise<R>
export async function mapEach<T, R>(xs: Iterable<T>, fn: Fn<T, R>): Promise<R[]> { const out: R[] = []; let i = 0; for (const x of xs) out.push(await fn(x, i++)); return out }
export const flatEach = async <T, R>(xs: Iterable<T>, fn: Fn<T, R | readonly R[]>): Promise<R[]> => (await mapEach(xs, fn)).flat() as R[]
export async function filterEach<T>(xs: Iterable<T>, fn: Fn<T, unknown>): Promise<T[]> { const out: T[] = []; let i = 0; for (const x of xs) if (await fn(x, i++)) out.push(x); return out }
export async function findEach<T>(xs: Iterable<T>, fn: Fn<T, unknown>): Promise<T | undefined> { let i = 0; for (const x of xs) if (await fn(x, i++)) return x }
export async function someEach<T>(xs: Iterable<T>, fn: Fn<T, unknown>) { let i = 0; for (const x of xs) if (await fn(x, i++)) return true; return false }
export const everyEach = async <T>(xs: Iterable<T>, fn: Fn<T, unknown>) => !await someEach(xs, async (x, i) => !await fn(x, i))
