/** A small drawing of the whole canvas, for as long as a part of it is out of sight. Press or drag in it to go there. */
import { MiniMap, useNodesStore, useReactFlow, useViewportStore, type Node } from '@xyflow/react'

export function MapOverview<N extends Node>({ look, cover = 0, moved }: { /** The colour of a node, by its name in the styles. */ look: (n: N) => string; /** How much of the right side an open panel covers. */ cover?: number; /** Somebody took the view in hand. */ moved?: () => void }) {
  const flow = useReactFlow()
  const box = useNodesStore(s => { let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
    for (const { internals: { positionAbsolute: p }, measured: m } of s.nodeLookup.values()) if (m.width && m.height) { l = Math.min(l, p.x); t = Math.min(t, p.y); r = Math.max(r, p.x + m.width); b = Math.max(b, p.y + m.height) }
    return [l, t, r, b].join() })
  // Two pixels of slack, because fitting everything rounds.
  const out = useViewportStore(s => { const [l, t, r, b] = box.split(',').map(Number), [x, y, z] = s.transform; return r > l && (l * z + x < -2 || t * z + y < -2 || r * z + x > s.width - cover + 2 || b * z + y > s.height + 2) })
  if (!out) return null
  return <div onPointerDownCapture={moved}><MiniMap<N> className="overview float" position="bottom-left" ariaLabel="Overview map. The outlined part is what you see now" style={{ width: 184, height: 116 }} nodeClassName={n => `at-${look(n) || 'idle'}`} nodeBorderRadius={6} pannable
    onClick={(_, to) => { const zoom = flow.getZoom(); void flow.setCenter(to.x + cover / 2 / zoom, to.y, { zoom, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300 }) }} /></div>
}
