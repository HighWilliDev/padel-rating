// Данные игры и модели рейтинга — перенос Rating.kt из Android-версии один в один.

export interface Player { name: string; initial: number; rating: number }
export interface SetResult { a: number; b: number; c: number; d: number; scoreA: number; scoreB: number }
export interface SavedGame { time: number; mode: string; players: Player[]; sets: SetResult[] }
// LUNDA_MODEL — оценка по опубликованным принципам Lunda; PLAYTOMIC — Elo с «надёжностью» в стиле Playtomic.
export type RatingMode = 'LUNDA_MODEL' | 'PLAYTOMIC'

export const clampRating = (v: number) => Math.min(7, Math.max(1, v))
// Округление «от нуля» до сотых, как String.format("%.2f") в Kotlin
export const fmt = (v: number) => ((Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-9)) / 100).toFixed(2)
export const signed = (v: number) => (v >= 0 ? '+' : '') + fmt(v)
const pad2 = (n: number) => String(n).padStart(2, '0')
export function formatDate(time: number): string {
  const d = new Date(time)
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}
export function modeLabel(mode: string): string {
  if (mode === 'PLAYTOMIC') return 'Playtomic-стиль'
  if (mode === 'ELO') return 'Elo Padel'
  return 'Lunda (оценка)'
}
export const parseMode = (m: string | null | undefined): RatingMode => (m === 'PLAYTOMIC' ? 'PLAYTOMIC' : 'LUNDA_MODEL')

// ---------- Модели рейтинга ----------
// Общее: шкала 1.00–7.00, сила пары = среднее рейтингов, ожидаемый результат по логистической кривой.
export const RATING_SCALE = 1.5
// Базовый шаг за сет: при равных парах победа +0.035, поражение −0.035.
export const K_SET = 0.07
// Playtomic-стиль: новичок двигается втрое быстрее, после RELIABLE_SETS сетов — базовый шаг.
export const RELIABLE_SETS = 20
export const NEW_PLAYER_BOOST = 2

export const expectedScore = (teamA: number, teamB: number) => 1 / (1 + Math.pow(10, (teamB - teamA) / RATING_SCALE))

export function reliabilityFactor(setsPlayed: number): number {
  const reliability = Math.min(1, Math.max(0, setsPlayed / RELIABLE_SETS))
  return 1 + NEW_PLAYER_BOOST * (1 - reliability)
}

export function calculate(before: number[], set: SetResult, mode: RatingMode, setsPlayed: number[]): number[] {
  const teamA = (before[set.a] + before[set.b]) / 2
  const teamB = (before[set.c] + before[set.d]) / 2
  // Только итог сета: победа 1, ничья 0.5, поражение 0. Разница геймов не влияет.
  const actualA = set.scoreA > set.scoreB ? 1 : set.scoreA < set.scoreB ? 0 : 0.5
  const surprise = actualA - expectedScore(teamA, teamB)
  const result = before.slice()
  const apply = (slot: number, sign: number) => {
    const k = mode === 'PLAYTOMIC' ? K_SET * reliabilityFactor(setsPlayed[slot]) : K_SET
    result[slot] = clampRating(result[slot] + sign * k * surprise)
  }
  apply(set.a, 1); apply(set.b, 1); apply(set.c, -1); apply(set.d, -1)
  return result
}

/** Пересчёт текущей игры от стартовых рейтингов. baseSets — сколько сетов каждый сыграл раньше. */
export function recalculate(players: Player[], sets: SetResult[], mode: RatingMode, baseSets: number[] = players.map(() => 0)): Player[] {
  let ratings = players.map(p => p.initial)
  const played = baseSets.slice()
  for (const s of sets) {
    ratings = calculate(ratings, s, mode, played)
    for (const i of [s.a, s.b, s.c, s.d]) played[i]++
  }
  return players.map((p, i) => ({ ...p, rating: ratings[i] }))
}

const key = (name: string) => name.trim().toLowerCase()

/** Опыт игроков по имени: число сетов в сохранённых играх. */
export function previousSets(names: string[], games: SavedGame[]): number[] {
  const counts = new Map<string, number>()
  for (const g of games) for (const s of g.sets) for (const slot of [s.a, s.b, s.c, s.d]) {
    const p = g.players[slot]
    if (p) counts.set(key(p.name), (counts.get(key(p.name)) ?? 0) + 1)
  }
  return names.map(n => counts.get(key(n)) ?? 0)
}
