import { useCallback, useEffect, useState } from 'react'
import type { Allowed } from '../../server/mac-desktop.ts'
import { api, type Settings } from './api.ts'
import { Act } from './ui.tsx'

/** Whether macOS lets Wurstcase show notifications. Looks again when you come back from System Settings. */
function useAllowed() {
  const [allowed, set] = useState<Allowed>(null)
  const look = useCallback(() => void api<{ allowed: Allowed }>('GET', '/notifications').then(r => set(r.allowed)).catch(() => {}), [])
  useEffect(() => { look(); addEventListener('focus', look); return () => removeEventListener('focus', look) }, [look])
  return [allowed, set] as const
}

const TURN_ON = 'In System Settings, turn on “Allow notifications” for Wurstcase.'
/** The one next step for each answer of macOS. */
function Next({ allowed, set, primary }: { allowed: Allowed; set: (a: Allowed) => void; primary?: boolean }) {
  const [asking, setAsking] = useState(false), look = primary ? 'primary' : 'small'
  if (allowed === 'off') return <Act className={look} run={() => api('POST', '/notifications/settings')}>Open System Settings</Act>
  if (allowed === 'unasked') return <><Act className={look} run={async () => { setAsking(true); try { set((await api<{ allowed: Allowed }>('POST', '/notifications/ask')).allowed) } finally { setAsking(false) } }}>Turn on</Act>{asking && <small role="status">macOS asks in the top right corner. Choose Allow.</small>}</>
  return null
}

/** The line in Settings. */
export function MacNotifications() {
  const [allowed, set] = useAllowed(), [sent, setSent] = useState(false)
  if (!allowed) return null
  return <div className="mac-notify"><span><b>{allowed === 'on' ? 'Notifications are on for this Mac' : allowed === 'script' ? 'Notifications come from Script Editor' : 'Notifications are off for this Mac'}</b>
    <small>{allowed === 'on' ? sent ? 'Test sent. Not there? Look in Notification Center, or check whether a Focus is on.' : 'A click on one opens the item it is about.' : allowed === 'off' ? TURN_ON : allowed === 'script' ? 'For the Wurstcase name, logo and links, run xcode-select --install and start Wurstcase again.' : 'macOS asks you once whether Wurstcase may show them.'}</small></span>
    {allowed === 'on' ? <Act className="small" run={async () => { await api('POST', '/connections/mac/test'); setSent(true) }}>Send a test</Act> : <Next allowed={allowed} set={set} />}</div>
}

const LATER = 'wurstcase-notify-later'
/** Offers to turn notifications on, while something would be sent to this Mac and macOS holds it back. "Not now" lasts until Settings. */
export function AskToNotify({ s }: { s: Settings }) {
  const [allowed, set] = useAllowed(), [later, setLater] = useState(() => localStorage.getItem(LATER) === '1')
  const wanted = s.alerts.to === 'mac' && (s.alerts.asking || s.alerts.failed || s.alerts.vote)
  if (later || !wanted || (allowed !== 'off' && allowed !== 'unasked')) return null
  return <section className="ask-notify float" aria-label="Notifications">
    <img src="/logo.png" alt="" width="40" height="26" />
    <div><b>Hear when Wurstcase needs you</b><p>{allowed === 'off' ? `Notifications are off for this Mac. ${TURN_ON}` : 'Get a notification when something waits for your answer or a step fails. A click opens it.'}</p>
      <div className="buttons"><Next allowed={allowed} set={set} primary /><button onClick={() => { localStorage.setItem(LATER, '1'); setLater(true) }}>Not now</button></div></div>
  </section>
}
