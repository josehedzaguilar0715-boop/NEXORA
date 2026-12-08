import { useEffect, useState } from 'react'

import { MARCA } from './producto'

/** Lema de la intro. */
export const TAGLINE = MARCA.tagline

/** Logo oficial del producto (Barbería Fénix o Abarrotes Rossi). */
export function Logo({ size = 32, title = MARCA.nombre }: { size?: number; title?: string }) {
  return <img src={MARCA.logo} width={size} height={size} alt={title} className="nx-mark" style={{ borderRadius: size * 0.22, objectFit: 'cover', display: 'block' }} />
}

const reduced = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/**
 * Intro obligatoria al abrir el enlace (spec §15): el logo aparece con un resplandor en degradado,
 * el nombre se revela letra por letra y después el lema. Dura unos 4 segundos, sin botón ni tecla
 * para saltarla. Con movimiento reducido se acorta, pero sigue saliendo.
 */
export function Intro() {
  const [show, setShow] = useState(() => {
    try { return !sessionStorage.getItem('nx_intro') } catch { return true }
  })
  useEffect(() => {
    if (!show) return
    try { sessionStorage.setItem('nx_intro', '1') } catch { /* sin almacenamiento: no pasa nada */ }
    const t = setTimeout(() => setShow(false), reduced() ? 1600 : 4000)
    return () => clearTimeout(t)
  }, [show])
  if (!show) return null
  return (
    <div className="intro" role="presentation" aria-label={`${MARCA.nombre}. ${TAGLINE}`} data-testid="intro">
      <div className="glow" />
      <div className="mark">
        <div className="intro-logo"><Logo size={132} /></div>
        <div className="word" aria-hidden>{MARCA.nombre.toUpperCase().split('').map((ch, i) => <span key={i} style={{ animationDelay: `${1.1 + i * 0.16}s` }}>{ch}</span>)}</div>
        <div className="tagline">{TAGLINE}</div>
      </div>
    </div>
  )
}
