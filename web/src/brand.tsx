import { useEffect, useState } from 'react'
import type { Overview, Persona } from './api.ts'

const cache = new Map<string, string>(), plates = new Map<string, string>()
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
const line = (h: number, s: number) => `hsl(${Math.round(h)} ${Math.round(Math.max(48, Math.min(86, s * 100)))}% var(--line-l))`

/** The most saturated colour of the product's logo, at a lightness that shows on both themes. */
function fromLogo(id: string, img: HTMLImageElement): string | null {
  const c = document.createElement('canvas'); c.width = c.height = 24
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 24, 24)
  const px = x.getImageData(0, 0, 24, 24).data, bins = new Array(36).fill(0), sat = new Array(36).fill(0)
  let light = 0, solid = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 120) continue
    const [r, g, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
    solid++; light += (max + min) / 2
    if (d < 0.15) continue
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60, l = (max + min) / 2, s = d / (1 - Math.abs(2 * l - 1) || 1)
    const k = Math.floor(h / 10) % 36; bins[k] += d; sat[k] = Math.max(sat[k], s)
  }
  const best = bins.indexOf(Math.max(...bins))
  // A white or black mark without its own background disappears on one of the themes, so give it one.
  if (solid < 576 * 0.75 && bins[best] <= 1.5) plates.set(id, light / solid > 0.6 ? '#17191c' : '#fff')
  return bins[best] > 1.5 ? line(best * 10 + 5, sat[best]) : null
}

export function useTint(p: Pick<Overview, 'id' | 'hasIcon'>): string {
  const fallback = line(hue(p.id), 0.6)
  const [tint, set] = useState(cache.get(p.id) ?? fallback)
  useEffect(() => {
    if (!p.hasIcon || cache.has(p.id)) return
    const img = new Image()
    img.onload = () => { try { const t = fromLogo(p.id, img) ?? 'var(--ink)'; cache.set(p.id, t); set(t) } catch { /* keep the fallback */ } }
    img.src = `/api/projects/${p.id}/icon`
    return () => { img.onload = null }
  }, [p.id, p.hasIcon])
  return tint
}

export function Logo({ p, size = 28 }: { p: Pick<Overview, 'id' | 'name' | 'hasIcon'>; size?: number }) {
  const tint = useTint(p), [broken, setBroken] = useState(false)
  return <span className="logo" style={{ width: size, height: size, fontSize: size * 0.5, ...(!p.hasIcon || broken ? { background: tint, color: 'var(--surface)' } : plates.has(p.id) ? { background: plates.get(p.id), padding: size * 0.14 } : {}) }}>
    {p.hasIcon && !broken ? <img src={`/api/projects/${p.id}/icon`} alt="" onError={() => setBroken(true)} /> : p.name[0]}
  </span>
}

// Drawn in one colour per person, so a portrait says who it is without guessing what they look like.
const CAP = 'M12.3 18.5C10.6 9.6 15 6.2 20 6.2s9.4 3.4 7.7 12.3c-.5-3.4-1.9-5-3.6-5.6-2.6 1-6.6 1-9 .2-1.4.8-2.4 2.3-2.8 5.4Z'
const HAIR: [back: string, front: string][] = [
  ['', CAP],
  ['M20 6c-7 0-9.8 4.6-9.8 11v11.5h19.6V17C29.8 10.6 27 6 20 6Z', CAP],
  ['M20 7.8a3.9 3.9 0 1 0 0-7.8 3.9 3.9 0 0 0 0 7.8Z', CAP],
  ['M20 5.5c-6.8 0-9.6 4.5-9.6 10.5 0 3.2.6 5.9 1.8 8h15.6c1.2-2.1 1.8-4.8 1.8-8 0-6-2.8-10.5-9.6-10.5Z', 'M12.3 18c-1-8 3-11 7.7-11s8.7 3 7.7 11c-.7-3-2.4-4.7-5.2-6.2-2.2 2.9-6.2 4.2-10.2 6.2Z'],
  ['M13 17a4 4 0 0 1-1.5-6.5A4.3 4.3 0 0 1 16 5.8a5 5 0 0 1 8 0 4.3 4.3 0 0 1 4.5 4.7A4 4 0 0 1 27 17Z', 'M12.4 17.5c-.8-4 1.3-7 3.6-6.5 1.3-1.8 3.4-1.6 4.3-.4 1.5-1.3 3.6-.8 4.2.7 2.3-.2 3.7 2.7 3.1 6.2-.6-2.2-1.7-3.3-3.2-3.3-1.5 1-3 .8-4.2-.1-1.4 1.1-3.2 1-4.3.1-1.7.2-2.9 1.3-3.5 3.3Z'],
  ['', 'M12.3 18c-.7-3.6-.5-6 .7-8C14 6 19 6.5 21 4.5c3.6.6 7.8 4.5 6.7 13.5-.4-2.6-1.3-4.4-2.7-5.5-4 1-8.2.7-10.7-.3-1.1 1.3-1.7 3.2-2 5.8Z'],
  ['', 'M11.3 14.6C11 8.5 15 5.6 20 5.6s9 2.9 8.7 9c0 1-.5 1.4-1.5 1.3-4.8-.7-9.6-.7-14.4 0-1 .1-1.5-.3-1.5-1.3Z'],
]
/** A person's portrait, always the same one. */
export const Face = ({ persona, state }: { persona: Persona; state?: string }) => {
  let n = 2166136261; for (const c of persona.id) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0
  n = Math.imul(n ^ n >>> 15, 2246822507) >>> 0; n ^= n >>> 13; n >>>= 0
  const h = n % 12 * 30, [back, front] = HAIR[(n >>> 8) % HAIR.length], tone = (s: number, light: number, dark: number) => ({ fill: `light-dark(hsl(${h} ${s}% ${light}%), hsl(${h} ${s * .7}% ${dark}%))` })
  return <span className={`face ${state ?? ''}`} title={persona.name}><svg viewBox="0 0 40 40" aria-hidden>
    <rect width="40" height="40" style={tone(68, 86, 27)} />
    {back && <path d={back} style={tone(42, 27, 12)} />}
    <path d="M5 42c0-8.5 6-12.5 15-12.5S35 33.5 35 42Z" style={tone(52, 50, 52)} />
    <path d="M16.8 24h6.4v5.5a3.2 3.2 0 0 1-6.4 0Z" style={tone(60, 80, 66)} />
    <ellipse cx="20" cy="18.2" rx="7.3" ry="8.3" style={tone(75, 94, 80)} />
    <path d={front} style={tone(42, 27, 12)} />
    <g style={tone(42, 22, 14)}><circle cx="17" cy="19" r="1" /><circle cx="23" cy="19" r="1" /></g>
    <path d="M17.6 22.6c1.4 1.3 3.4 1.3 4.8 0" fill="none" strokeWidth="1.1" strokeLinecap="round" style={{ stroke: tone(42, 22, 14).fill }} />
    {(n >>> 16) % 3 === 0 && <g fill="none" strokeWidth=".9" style={{ stroke: tone(42, 22, 14).fill }}><circle cx="17" cy="19" r="2.5" /><circle cx="23" cy="19" r="2.5" /><path d="M19.5 19h1" /></g>}
  </svg></span>
}
