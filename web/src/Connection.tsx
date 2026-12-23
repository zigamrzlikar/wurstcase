/** The cards Settings is made of. */
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'

export type Light = 'done' | 'idle' | 'failed' | 'asking'
/** One part of a section, with a head like a step on the canvas. */
export const SetCard = ({ icon, title, note, light, say, wide, children }: { icon: IconName; title: string; note?: ReactNode; /** How it stands, as a dot with a word beside it. */ light?: Light; say?: string; wide?: boolean; children?: ReactNode }) => <section className={`cfg-card ${wide ? 'wide' : ''}`}>
  <header><span className="glyph" aria-hidden><Icon name={icon} size={14} /></span><h2>{title}</h2>{light && <span className={`cfg-say ${light}`}><i className={`dot ${light}`} aria-hidden />{say}</span>}</header>
  <div className="cfg-body">{note && <p className="muted">{note}</p>}{children}</div>
</section>

/** A tool the factory is connected to, or could be. A sign-in or a list of checks goes inside. */
export const Connection = SetCard
