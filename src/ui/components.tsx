import type { ComponentChildren } from 'preact'
import { useEffect } from 'preact/hooks'
import { fmt, signed } from '../logic/rating'

export const AVATAR_COLORS = ['#1F5FA8', '#1C8C92', '#6E7F00', '#E0674A']

export function Icon({ path, size = 24, class: cls, style }: { path: string; size?: number; class?: string; style?: any }) {
  return <svg class={'icon ' + (cls ?? '')} width={size} height={size} viewBox="0 0 24 24" style={style} aria-hidden="true"><path d={path} /></svg>
}

export function IconButton({ path, label, onClick, size = 24, small, color, class: cls }: {
  path: string; label: string; onClick: () => void; size?: number; small?: boolean; color?: string; class?: string
}) {
  return (
    <button class={`icon-btn ${small ? 'sm' : ''} ${cls ?? ''}`} aria-label={label} title={label} onClick={onClick} style={color ? { color } : undefined}>
      <Icon path={path} size={size} />
    </button>
  )
}

export function SectionTitle({ title, trailing, action, style }: { title: string; trailing?: string; action?: ComponentChildren; style?: any }) {
  return (
    <div class="section-title" style={style}>
      <div class="bar" />
      <h2>{title}</h2>
      {trailing != null ? <span class="badge">{trailing}</span> : <span style={{ marginLeft: 'auto' }} />}
      {action}
    </div>
  )
}

export function Card({ children, gap = 12, style }: { children: ComponentChildren; gap?: number; style?: any }) {
  return <section class="card" style={{ gap: `${gap}px`, ...style }}>{children}</section>
}

export function EmptyNote({ text, icon }: { text: string; icon: string }) {
  return <div class="empty"><Icon path={icon} /><span>{text}</span></div>
}

export function Avatar({ index, name, size = 42 }: { index: number; name: string; size?: number }) {
  const letter = name.trim()[0]?.toUpperCase() ?? `${index + 1}`
  return <span class="avatar" style={{ width: size, height: size, fontSize: size * 0.44, background: AVATAR_COLORS[index % AVATAR_COLORS.length] }}>{letter}</span>
}

export function DeltaChip({ diff, compact }: { diff: number; compact?: boolean }) {
  const neutral = Math.abs(diff) < 0.005
  const color = neutral ? 'var(--on-surface-variant)' : diff > 0 ? 'var(--up)' : 'var(--down)'
  const text = neutral ? signed(0) : (diff > 0 ? '▲ ' : '▼ ') + signed(diff)
  return <span class="delta" style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)`, fontSize: compact ? 11.5 : 12 }}>{text}</span>
}

/** Шкала 1.00–7.00: от синего корта через Aqua Splash к жёлтому мячу */
export function RatingBar({ rating }: { rating: number }) {
  const f = Math.min(1, Math.max(0, (rating - 1) / 6))
  return <div class="rating-bar"><div style={{ width: `${f * 100}%` }} /></div>
}

export function ScorePill({ a, b, small }: { a: number; b: number; small?: boolean }) {
  return (
    <span class={'score-pill' + (small ? ' small' : '')}>
      <span class={a >= b ? 'hi' : 'lo'}>{a}</span><span class="lo"> : </span><span class={b >= a ? 'hi' : 'lo'}>{b}</span>
    </span>
  )
}

export function TeamLine({ text, accent, winner }: { text: string; accent: string; winner: boolean }) {
  return (
    <div class="row gap8">
      <span class="dot" style={{ background: accent }} />
      <span style={{ fontWeight: winner ? 700 : 500, color: winner ? 'var(--on-surface)' : 'var(--on-surface-variant)' }}>{text}</span>
    </div>
  )
}

export function TeamPanel({ title, container, accent, children }: { title: string; container: string; accent: string; children: ComponentChildren }) {
  return (
    <div class="team-panel" style={{ background: container }}>
      <div class="row gap6"><span class="dot" style={{ background: accent }} /><span class="bold small" style={{ color: accent }}>{title}</span></div>
      {children}
    </div>
  )
}

export function VsDivider() {
  return <div class="vs"><div class="line" /><div class="ball">VS</div><div class="line" /></div>
}

export function Segmented<T>({ options, value, onChange, tertiary }: {
  options: { value: T; label: ComponentChildren }[]; value: T; onChange: (v: T) => void; tertiary?: boolean
}) {
  return (
    <div class={'segmented' + (tertiary ? ' tertiary' : '')} role="tablist">
      {options.map(o => (
        <button role="tab" aria-selected={o.value === value} class={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Dialog({ title, children, actions, onDismiss }: { title: string; children: ComponentChildren; actions: ComponentChildren; onDismiss: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDismiss() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDismiss])
  return (
    <div class="scrim" onClick={e => { if (e.target === e.currentTarget) onDismiss() }}>
      <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <div class="col gap8">{children}</div>
        <div class="actions">{actions}</div>
      </div>
    </div>
  )
}

/** Убрать клавиатуру: снять фокус с активного поля */
export const hideKeyboard = () => (document.activeElement as HTMLElement | null)?.blur?.()

/** Enter/«Готово» на клавиатуре — убрать её (или перейти дальше) */
export const onEnter = (action: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); action() } }

export const ratingText = fmt
