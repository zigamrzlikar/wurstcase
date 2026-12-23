import { useState } from 'react'
import { readDoc, type Block } from './doc.ts'
import { Icon } from './Icon.tsx'
import { EFFORT, Inline, Text, WEIGHT } from './ui.tsx'

/** Opens the finding a task became, if there is one. */
type To = (title: string) => string | undefined
function Blocks({ blocks, to }: { blocks: Block[]; to?: To }) {
  return <>{blocks.map((b, i) => b.type === 'text' ? <Text key={i}>{b.text}</Text>
    : b.type === 'facts' ? <dl key={i} className="facts">{b.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><Inline>{v}</Inline></dd></div>)}</dl>
    : <ol key={i} className={`tasks ${b.ordered ? 'ordered' : ''}`}>{b.items.map((x, n) => { const href = to?.(x.title); return <li key={n}>
      <header>{b.ordered && <i className="count">{n + 1}</i>}<h4><Inline>{x.title}</Inline></h4>{href && <a className="button small" href={href}>Open<Icon name="right" size={13} /></a>}</header>
      {x.weight && <p className="tags"><span className={`tag ${x.weight}`}><i className={`sev-dot ${x.weight}`} />{WEIGHT[x.weight]}</span>{x.size && <span className="tag">{EFFORT[x.size]}</span>}</p>}
      {x.text && <p><Inline>{x.text}</Inline></p>}
      {x.done && <div className="done-when"><Icon name="check" size={14} /><span><b>Done when</b><Inline>{x.done}</Inline></span></div>}</li> })}</ol>)}</>
}

/** A written report as chapters you can open, with its facts and tasks set apart. */
export function DocView({ children, to }: { children: string; to?: To }) {
  const d = readDoc(children), all = d.chapters.map((_, i) => i), [open, set] = useState<Set<number>>(new Set([0])), whole = open.size === all.length
  return <>
    <Blocks blocks={d.intro} to={to} />
    {all.length > 1 && <div className="chapters-head"><b>{all.length} parts</b><button className="small" onClick={() => set(new Set(whole ? [] : all))}>{whole ? 'Close all' : 'Open all'}</button></div>}
    {d.chapters.map((c, i) => { const tasks = c.blocks.reduce((n, b) => n + (b.type === 'items' && b.items.some(x => x.weight) ? b.items.length : 0), 0), on = open.has(i); return <section key={i} className={`chapter ${on ? 'on' : ''}`}>
      <button className="chapter-head" aria-expanded={on} onClick={() => set(s => { const n = new Set(s); on ? n.delete(i) : n.add(i); return n })}><i className="count">{i + 1}</i><span>{c.kicker && <small>{c.kicker}</small>}<b><Inline>{c.title}</Inline></b></span>{tasks > 0 && <span className="tag">{tasks} {tasks === 1 ? 'task' : 'tasks'}</span>}<Icon name="right" size={14} /></button>
      {on && <div className="chapter-body"><Blocks blocks={c.blocks} to={to} /></div>}</section> })}
  </>
}
