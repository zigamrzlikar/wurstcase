/** Sends short messages: to this computer, Slack, Discord or a webhook. */
import { randomUUID } from 'node:crypto'
import { PORT } from './config.ts'
import { afterwards, atomic, settings } from './db.ts'
import { macNotification } from './mac-desktop.ts'
import { MAC, notification } from './system.ts'
import { drop, keep, QUIET, secret } from './vault.ts'
import type { Connection } from './types.ts'

export const sent: { to: string; title: string; text: string }[] = []

/** An address that lets anyone post is a secret, so it lives with the other secrets. */
const service = (id: string) => `wurstcase-connection-${id}`

export function checkAddress(type: Connection['type'], raw: string): string {
  let u: URL
  try { u = new URL(raw.trim()) } catch { throw new Error('That is not a web address') }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname)
  if (u.protocol !== 'https:' && !(type === 'webhook' && u.protocol === 'http:' && local)) throw new Error('The address must start with https://')
  if (type === 'slack' && !(u.hostname === 'hooks.slack.com' && u.pathname.length > 10)) throw new Error('A Slack address starts with https://hooks.slack.com/')
  if (type === 'discord' && !(/^((ptb|canary)\.)?discord(app)?\.com$/.test(u.hostname) && u.pathname.startsWith('/api/webhooks/'))) throw new Error('A Discord address starts with https://discord.com/api/webhooks/')
  if (/["\\\s]/.test(u.href) || u.href.length > 1000) throw new Error('This address has characters that cannot be stored')
  return u.href
}

export async function addConnection(raw: { name?: unknown; type?: unknown; url?: unknown }): Promise<Connection> {
  const type = (['slack', 'discord', 'webhook'] as const).find(t => t === raw.type), name = String(raw.name ?? '').trim().slice(0, 40)
  if (!type) throw new Error('Choose Slack, Discord or a webhook')
  if (!name) throw new Error('Give it a name')
  const c: Connection = { id: randomUUID().slice(0, 8), name, type }
  await keep(service(c.id), checkAddress(type, String(raw.url ?? '')))
  await atomic(async () => settings.set({ connections: [...(await settings.get()).connections, c] }))
  return c
}
export async function removeConnection(id: string) {
  const s = await settings.get()
  if (!s.connections.some(c => c.id === id)) return
  await drop(service(id))
  await atomic(async () => { const s = await settings.get(); await settings.set({ connections: s.connections.filter(c => c.id !== id), ...(s.alerts.to === id && { alerts: { ...s.alerts, to: 'mac' } }) }) })
}

export const linkTo = (hash: string) => `http://localhost:${PORT}/#/${hash}`
export const placeName = async (to: string) => to === 'mac' ? 'this computer' : (await settings.get()).connections.find(c => c.id === to)?.name ?? null

/** Sends one message, or throws a sentence that can be shown. Error texts never contain the address. A click opens the link, or else the last one in the text. */
export async function send(to: string, title: string, text: string, link?: string): Promise<void> {
  const c = (await settings.get()).connections.find(x => x.id === to)
  if (to !== 'mac' && !c) throw new Error('The place this message goes to was removed. Choose another in the step.')
  if (!c) {
    if (QUIET) { sent.push({ to, title, text }); return }
    await (MAC ? macNotification(title, text, link) : notification(title, text))
    return
  }
  const url = await secret(service(c.id))
  if (!url) throw new Error(`The address of ${c.name} is not stored any more. Add it again in Settings.`)
  if (QUIET && !url.startsWith('http://127.0.0.1')) { sent.push({ to, title, text }); return }
  const plain = `${title}\n${text}`.trim()
  const body = c.type === 'slack' ? { text: plain.slice(0, 3500).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') } : c.type === 'discord' ? { content: plain.slice(0, 1900), allowed_mentions: { parse: [] } } : { title, text, at: new Date().toISOString() }
  const r = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (!r?.ok) throw new Error(`${c.name} did not take the message${r ? ` (it answered ${r.status})` : ''}`)
}

/** Tells you something without being asked, if you want that. Never stops the work it reports on. */
export function alert(what: 'asking' | 'failed' | 'vote', title: string, text: string) {
  afterwards(() => void settings.get().then(({ alerts }) => alerts[what] ? send(alerts.to, title, text) : undefined).catch(e => console.error(`Alert: ${e.message}`)))
}
