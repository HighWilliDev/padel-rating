// Отправка результатов: картинки PNG (перенос отрисовки из Android-версии) и текстовые файлы.
// На iPhone — системное меню «Поделиться» (Web Share API с файлами), иначе — скачивание файла.
import { gameText, setTeamsText } from './logic/game'
import { fmt, formatDate, modeLabel, signed, type SavedGame } from './logic/rating'
import { FORMAT_INFO, isDone, openRounds, tournamentText, type TStanding, type Tournament } from './logic/tournament'

const NAVY = '#0B2545', COURT = '#13447E', AQUA = '#85CED1', BALL = '#DCF548', CLOUD = '#F0EEE9'
const INK = '#0E1A2B', MUTED = '#5B6675', BORDER = '#E2DFD7', UP = '#1E8A5A', DOWN = '#D8452F'
const AVATARS = ['#1F5FA8', '#1C8C92', '#6E7F00', '#E0674A']
const MEDALS = ['#E8B931', '#B8C0CC', '#CD7F4A']
const TEAM_A = '#1F5FA8', TEAM_B = '#1C7C82'
const COND = '"Roboto Condensed", "Arial Narrow", sans-serif'
const SANS = '-apple-system, "SF Pro Text", Roboto, sans-serif'

type Ctx = CanvasRenderingContext2D
type Align = 'left' | 'center' | 'right'

function font(c: Ctx, size: number, opts: { bold?: boolean; cond?: boolean } = {}) {
  c.font = `${opts.bold || opts.cond ? 700 : 400} ${size}px ${opts.cond ? COND : SANS}`
}
function text(c: Ctx, s: string, x: number, y: number, size: number, color: string, opts: { bold?: boolean; cond?: boolean; align?: Align; spacing?: number } = {}) {
  font(c, size, opts)
  c.fillStyle = color
  c.textAlign = opts.align ?? 'left'
  ;(c as any).letterSpacing = opts.spacing ? `${opts.spacing * size}px` : '0px'
  c.fillText(s, x, y)
  ;(c as any).letterSpacing = '0px'
}
/** Обрезать строку многоточием под ширину (текущий шрифт должен быть уже выставлен через font()) */
function fit(c: Ctx, s: string, maxW: number, size: number, opts: { bold?: boolean; cond?: boolean } = {}): string {
  font(c, size, opts)
  const w = Math.max(40, maxW)
  if (c.measureText(s).width <= w) return s
  let lo = 0, hi = s.length
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(s.slice(0, mid) + '…').width <= w) lo = mid; else hi = mid - 1 }
  return s.slice(0, lo).trimEnd() + '…'
}
function rrect(c: Ctx, l: number, t: number, r: number, b: number, rad: number, fill?: string, stroke?: string) {
  c.beginPath(); c.roundRect(l, t, r - l, b - t, rad)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke() }
}
function circle(c: Ctx, x: number, y: number, r: number, fill: string) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill() }
const alpha = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0')

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d')!
  c.fillStyle = CLOUD; c.fillRect(0, 0, w, h)
  return [cv, c]
}

/** Шапка картинок: градиент «корт», линии корта, мяч, жёлтая полоса, заголовок и две строки. */
function drawHeader(c: Ctx, wf: number, headerH: number, pad: number, title: string, line1: string, line2: string) {
  const g = c.createLinearGradient(0, 0, wf, headerH); g.addColorStop(0, NAVY); g.addColorStop(1, COURT)
  c.fillStyle = g; c.fillRect(0, 0, wf, headerH)
  c.save()
  c.beginPath(); c.rect(0, 0, wf, headerH); c.clip()
  c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 3
  const cl = wf * 0.5, ct = 48, cr = wf + 80, cb = headerH + 60
  c.strokeRect(cl, ct, cr - cl, cb - ct)
  const s1 = cl + (cr - cl) * 0.18, s2 = cr - (cr - cl) * 0.18
  c.beginPath(); c.moveTo(s1, ct); c.lineTo(s1, cb); c.moveTo(s2, ct); c.lineTo(s2, cb); c.moveTo(s1, (ct + cb) / 2); c.lineTo(s2, (ct + cb) / 2); c.stroke()
  c.strokeStyle = 'rgba(255,255,255,0.27)'; c.lineWidth = 7
  c.beginPath(); c.moveTo((cl + cr) / 2, ct - 12); c.lineTo((cl + cr) / 2, cb); c.stroke()
  const bx = wf - 160, by = 150, br = 60
  circle(c, bx, by, br, BALL)
  c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.clip()
  c.strokeStyle = '#fff'; c.lineWidth = 6
  c.beginPath(); c.arc(bx - 82, by, br, 0, Math.PI * 2); c.stroke()
  c.beginPath(); c.arc(bx + 82, by, br, 0, Math.PI * 2); c.stroke()
  c.restore()
  c.fillStyle = BALL; c.fillRect(0, headerH - 10, wf, 10)
  text(c, title, pad, 130, 72, '#fff', { cond: true, spacing: 0.06 })
  // Строка не влезает до мяча — уменьшаем шрифт (до 26px), и только потом многоточие
  const shrink = (s: string, size: number, bold: boolean) => {
    let z = size
    for (; z > 26; z -= 1) { font(c, z, { bold }); if (c.measureText(s).width <= wf - pad - 250) break }
    return z
  }
  const z1 = shrink(line1, 38, true), z2 = shrink(line2, 32, false)
  text(c, fit(c, line1, wf - pad - 250, z1, { bold: true }), pad, 194, z1, AQUA, { bold: true })
  text(c, fit(c, line2, wf - pad - 250, z2), pad, 246, z2, 'rgba(255,255,255,0.8)')
}

export function buildGameImage(g: SavedGame): HTMLCanvasElement {
  const w = 1080, pad = 56, headerH = 300, playerRow = 104, playerGap = 16, setRow = 92, setGap = 14
  const setCount = Math.max(1, g.sets.length)
  const h = Math.round(headerH + 110 + g.players.length * (playerRow + playerGap) + 110 + setCount * (setRow + setGap) + 100)
  const [cv, c] = canvas(w, h)
  drawHeader(c, w, headerH, pad, 'PADEL RATING', formatDate(g.time), 'Модель: ' + modeLabel(g.mode))
  let y = headerH + 82
  text(c, 'ИГРОКИ · СТАРТ → ИТОГ', pad, y, 32, COURT, { cond: true, spacing: 0.08 })
  y += 28
  g.players.forEach((p, i) => {
    rrect(c, pad, y, w - pad, y + playerRow, 30, '#fff', BORDER)
    const cy = y + playerRow / 2
    circle(c, pad + 56, cy, 32, AVATARS[i % AVATARS.length])
    text(c, p.name.trim()[0]?.toUpperCase() ?? `${i + 1}`, pad + 56, cy + 12, 34, '#fff', { cond: true, align: 'center' })
    const diff = p.rating - p.initial
    const neutral = Math.abs(diff) < 0.005
    const dColor = neutral ? MUTED : diff > 0 ? UP : DOWN
    const dText = neutral ? signed(0) : signed(diff)
    font(c, 30, { cond: true })
    const pr = w - pad - 24, pl = pr - c.measureText(dText).width - 36
    rrect(c, pl, cy - 25, pr, cy + 25, 25, alpha(dColor, 0.14))
    text(c, dText, pl + 18, cy + 10, 30, dColor, { cond: true })
    const ratingText = `${fmt(p.initial)} → ${fmt(p.rating)}`
    text(c, ratingText, pl - 22, cy + 12, 36, INK, { cond: true, align: 'right' })
    font(c, 36, { cond: true })
    const nameMax = pl - 22 - c.measureText(ratingText).width - 24 - (pad + 104)
    text(c, fit(c, p.name, nameMax, 36), pad + 104, cy + 12, 36, INK)
    y += playerRow + playerGap
  })
  y += 56
  text(c, 'СЕТЫ', pad, y, 32, COURT, { cond: true, spacing: 0.08 })
  y += 28
  if (g.sets.length === 0) {
    rrect(c, pad, y, w - pad, y + setRow, 26, '#fff', BORDER)
    text(c, 'нет сетов', pad + 32, y + setRow / 2 + 12, 32, MUTED)
  }
  g.sets.forEach((s, i) => {
    rrect(c, pad, y, w - pad, y + setRow, 26, '#fff', BORDER)
    const pillR = w - pad - 20, pillL = pillR - 170
    rrect(c, pillL, y + 16, pillR, y + setRow - 16, 20, NAVY)
    text(c, `${s.scoreA} : ${s.scoreB}`, (pillL + pillR) / 2, y + setRow / 2 + 14, 40, BALL, { cond: true, align: 'center' })
    text(c, `СЕТ ${i + 1}`, pad + 28, y + 34, 24, '#1C7C82', { cond: true, spacing: 0.08 })
    text(c, fit(c, setTeamsText(g, s), pillL - 24 - (pad + 28), 32), pad + 28, y + 72, 32, INK)
    y += setRow + setGap
  })
  text(c, 'Padel Rating Tracker', w / 2, h - 40, 26, MUTED, { align: 'center' })
  return cv
}

const pluralRounds = (n: number) => n % 100 >= 11 && n % 100 <= 14 ? 'раундов' : n % 10 === 1 ? 'раунд' : n % 10 >= 2 && n % 10 <= 4 ? 'раунда' : 'раундов'

/** Инфографика турнира: шапка, пьедестал, таблица с рейтингом, все раунды. Ширина 1080. */
export function buildTournamentImage(t: Tournament, table: TStanding[]): HTMLCanvasElement {
  const w = 1080, pad = 56, headerH = 300, rowH = 84, matchH = 64
  const rounds = openRounds(t).filter(r => r.matches.some(isDone))
  const podiumN = Math.min(3, table.filter(s => s.played > 0).length)
  const podiumH = podiumN > 0 ? 520 : 0
  const tableH = 70 + 52 + table.length * rowH
  const roundsH = 70 + rounds.reduce((s, r) => s + 64 + r.matches.length * matchH + (r.resting.length ? 44 : 0) + 20, 0)
  const h = Math.round(headerH + 40 + podiumH + tableH + 40 + roundsH + 100)
  const [cv, c] = canvas(w, h)
  const name = (i: number) => t.players[i].name
  drawHeader(c, w, headerH, pad, 'PADEL ТУРНИР', `${FORMAT_INFO[t.format].title} · ${formatDate(t.id)}`,
    `Очков в матче: ${t.points} · ${t.players.length} уч. · ${rounds.length} ${pluralRounds(rounds.length)}`)
  let y = headerH + 40

  // Пьедестал: 2 — 1 — 3
  if (podiumN > 0) {
    y += 42
    text(c, 'ПОБЕДИТЕЛИ', pad, y, 32, COURT, { cond: true, spacing: 0.08 })
    y += 24
    const aL = pad, aT = y, aR = w - pad, aB = y + podiumH - 90
    rrect(c, aL, aT, aR, aB, 34, NAVY)
    const colW = (aR - aL - 40) / 3, baseY = aB - 28
    const heights = [210, 170, 135]
    ;[1, 0, 2].forEach((place, col) => {
      if (place >= podiumN) return
      const s = table[place]
      const cx = aL + 20 + colW * col + colW / 2
      const top = baseY - heights[place]
      rrect(c, cx - colW / 2 + 14, top, cx + colW / 2 - 14, baseY, 22, place === 0 ? 'rgba(255,255,255,0.19)' : 'rgba(255,255,255,0.11)')
      text(c, `${place + 1}`, cx, top + 66, 60, place === 0 ? BALL : 'rgba(255,255,255,0.67)', { cond: true, align: 'center' })
      text(c, `${s.wins} поб. · ${s.diff > 0 ? '+' : ''}${s.diff}`, cx, top + 108, 28, 'rgba(255,255,255,0.8)', { cond: true, align: 'center' })
      const my = top - 120
      circle(c, cx, my, 38, MEDALS[place])
      c.beginPath(); c.arc(cx, my, 38, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,0.53)'; c.lineWidth = 5; c.stroke()
      text(c, name(s.player).trim()[0]?.toUpperCase() ?? `${place + 1}`, cx, my + 14, 40, INK, { cond: true, align: 'center' })
      const ns = place === 0 ? 36 : 32
      text(c, fit(c, name(s.player), colW - 24, ns, { bold: true }), cx, top - 46, ns, '#fff', { bold: true, align: 'center' })
    })
    y = aB + 40
  }

  // Таблица
  y += 42
  text(c, 'ТАБЛИЦА', pad, y, 32, COURT, { cond: true, spacing: 0.08 })
  y += 24
  const colRating = w - pad - 28, colPts = colRating - 230, colDiff = colPts - 86, colWins = colDiff - 86
  text(c, 'ИГРОК', pad + 100, y + 34, 24, MUTED, { cond: true, spacing: 0.06 })
  for (const [s, x] of [['В', colWins], ['Δ', colDiff], ['О', colPts], ['РЕЙТИНГ', colRating]] as [string, number][]) {
    text(c, s, x, y + 34, 24, MUTED, { cond: true, align: 'right', spacing: 0.06 })
  }
  y += 52
  table.forEach((s, i) => {
    rrect(c, pad, y, w - pad, y + rowH - 10, 22, '#fff', BORDER)
    const cy = y + (rowH - 10) / 2
    if (i < 3 && s.played > 0) {
      circle(c, pad + 46, cy, 24, MEDALS[i])
      text(c, `${i + 1}`, pad + 46, cy + 10, 28, INK, { cond: true, align: 'center' })
    } else text(c, `${i + 1}`, pad + 46, cy + 10, 28, MUTED, { cond: true, align: 'center' })
    const bold = i === 0 && s.played > 0
    text(c, fit(c, name(s.player), colWins - 60 - (pad + 100), 32, { bold }), pad + 100, cy + 11, 32, INK, { bold })
    text(c, `${s.wins}`, colWins, cy + 12, 34, INK, { cond: true, align: 'right' })
    text(c, (s.diff > 0 ? '+' : '') + s.diff, colDiff, cy + 12, 34, s.diff > 0 ? UP : s.diff < 0 ? DOWN : MUTED, { cond: true, align: 'right' })
    text(c, `${s.pointsFor}`, colPts, cy + 12, 34, MUTED, { cond: true, align: 'right' })
    const d = s.ratingNow - s.ratingStart
    const dColor = Math.abs(d) < 0.005 ? MUTED : d > 0 ? UP : DOWN
    text(c, fmt(s.ratingNow), colRating, cy - 2, 34, INK, { cond: true, align: 'right' })
    text(c, Math.abs(d) < 0.005 ? '±0.00' : (d > 0 ? '▲ ' : '▼ ') + signed(d), colRating, cy + 28, 22, dColor, { cond: true, align: 'right' })
    y += rowH
  })

  // Раунды
  y += 40 + 42
  text(c, 'РАУНДЫ', pad, y, 32, COURT, { cond: true, spacing: 0.08 })
  y += 24
  for (const r of rounds) {
    const ri = t.rounds.indexOf(r)
    const hh = 64 + r.matches.length * matchH + (r.resting.length ? 44 : 0)
    rrect(c, pad, y, w - pad, y + hh, 26, '#fff', BORDER)
    text(c, `РАУНД ${ri + 1}${r.matches.length === 1 ? ` · КОРТ ${r.matches[0].court + 1}` : ''}`, pad + 28, y + 42, 24, '#1C7C82', { cond: true, spacing: 0.08 })
    let my = y + 64
    const mid = w / 2
    for (const m of r.matches) {
      const cy = my + matchH / 2
      const aWin = isDone(m) && m.scoreA! > m.scoreB!, bWin = isDone(m) && m.scoreB! > m.scoreA!
      const pillW = 150
      rrect(c, mid - pillW / 2, cy - 24, mid + pillW / 2, cy + 24, 18, NAVY)
      text(c, isDone(m) ? `${m.scoreA} : ${m.scoreB}` : '—', mid, cy + 12, 34, BALL, { cond: true, align: 'center' })
      const leftX = pad + 28
      const maxTeam = mid - pillW / 2 - 18 - leftX
      if (r.matches.length > 1) text(c, `К${m.court + 1}`, leftX, cy + 9, 24, MUTED, { cond: true })
      const lx = r.matches.length > 1 ? leftX + 44 : leftX
      circle(c, lx + 6, cy, 6, TEAM_A)
      const aT = fit(c, `${name(m.a1)} + ${name(m.a2)}`, maxTeam - (lx - leftX) - 20, 30, { bold: aWin })
      text(c, aT, lx + 20, cy + 10, 30, bWin ? MUTED : INK, { bold: aWin })
      const rx = w - pad - 28
      circle(c, rx - 6, cy, 6, TEAM_B)
      const bT = fit(c, `${name(m.b1)} + ${name(m.b2)}`, maxTeam - 20, 30, { bold: bWin })
      text(c, bT, rx - 20, cy + 10, 30, aWin ? MUTED : INK, { bold: bWin, align: 'right' })
      my += matchH
    }
    if (r.resting.length) text(c, fit(c, 'Отдых: ' + r.resting.map(name).join(', '), w - 2 * pad - 56, 26), pad + 28, my + 26, 26, MUTED)
    y += hh + 20
  }
  text(c, `Padel Rating Tracker · рейтинг: ${modeLabel(t.mode)}`, w / 2, h - 40, 26, MUTED, { align: 'center' })
  return cv
}

// ---------- Отправка ----------

const stamp = (time: number) => {
  const d = new Date(time), p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`
}

/** PNG синхронно (toDataURL), чтобы вызов «Поделиться» остался в рамках нажатия — Safari этого требует */
function canvasToBlob(cv: HTMLCanvasElement): Blob {
  const bin = atob(cv.toDataURL('image/png').split(',')[1])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: 'image/png' })
}

async function shareBlob(blob: Blob, fileName: string, title: string) {
  const file = new File([blob], fileName, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }) } catch { /* отмена пользователем */ }
    return
  }
  // Нет системного меню (компьютер) — скачать файл
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = fileName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const textBlob = (s: string) => new Blob([s], { type: 'text/plain' })

export const shareGameImage = (g: SavedGame) => shareBlob(canvasToBlob(buildGameImage(g)), `padel_game_${stamp(g.time)}.png`, 'Padel Rating — игра')
export const shareGameText = (g: SavedGame) => shareBlob(textBlob(gameText(g)), `padel_game_${stamp(g.time)}.txt`, 'Padel Rating — игра')
export const shareTournamentImage = (t: Tournament, table: TStanding[]) =>
  shareBlob(canvasToBlob(buildTournamentImage(t, table)), `padel_tournament_${stamp(t.id)}.png`, 'Padel Rating — турнир')
export const shareTournamentText = (t: Tournament, table: TStanding[]) =>
  shareBlob(textBlob(tournamentText(t, table)), `padel_tournament_${stamp(t.id)}.txt`, 'Padel Rating — турнир')

/** Файл-копия всех данных (тот же формат, что в Android-версии) */
export const shareBackup = (json: string, now = Date.now()) =>
  shareBlob(new Blob([json], { type: 'application/json' }), `padel_backup_${stamp(now)}.json`, 'Padel Rating — копия')
