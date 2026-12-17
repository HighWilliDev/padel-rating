// Турнир: форматы, расписание, таблица — перенос Tournament.kt из Android-версии один в один.
import { Rng } from './random'
import { calculate, fmt, formatDate, modeLabel, parseMode, previousSets, signed, type SavedGame } from './rating'

export type TFormat = 'FLEX' | 'CLASSIC' | 'MEXICANO' | 'TEAM'
export const FORMATS: TFormat[] = ['FLEX', 'CLASSIC', 'MEXICANO', 'TEAM']
export const FORMAT_INFO: Record<TFormat, { title: string; about: string }> = {
  FLEX: {
    title: 'Американо флекс',
    about: 'Пары подбираются перед каждым раундом: новые партнёры и соперники, отдых по очереди, силы пар выровнены по рейтингу. Число раундов не фиксировано — играйте сколько успеете и завершите турнир.',
  },
  CLASSIC: {
    title: 'Классическое Американо',
    about: 'Расписание составляется заранее: каждый играет в паре с каждым по одному разу (насколько позволяют число игроков и кортов).',
  },
  MEXICANO: {
    title: 'Мексикано',
    about: 'Первый раунд — по рейтингу (1+4 против 2+3), дальше пары по таблице: 1+3 против 2+4, 5+7 против 6+8 и т. д. Чем выше в таблице, тем сильнее соперники.',
  },
  TEAM: {
    title: 'Командное Американо',
    about: 'Постоянные пары, выровненные по рейтингу (сильный + слабый), играют каждая с каждой. Нужно чётное число игроков.',
  },
}

export interface TPlayer { name: string; rating: number }
export interface TMatch { court: number; a1: number; a2: number; b1: number; b2: number; scoreA: number | null; scoreB: number | null }
export interface TRound { matches: TMatch[]; resting: number[] }
/**
 * rounds — открытые раунды (FLEX/MEXICANO) или всё расписание (CLASSIC/TEAM); current — индекс текущего раунда.
 * Раунды после current у CLASSIC/TEAM — ещё не сыгранное расписание.
 */
export interface Tournament {
  id: number
  format: TFormat
  points: number
  courts: number
  mode: string
  players: TPlayer[]
  rounds: TRound[]
  current: number
  finishedAt: number | null
}

const match = (court: number, a1: number, a2: number, b1: number, b2: number): TMatch => ({ court, a1, a2, b1, b2, scoreA: null, scoreB: null })
export const isDone = (m: TMatch) => m.scoreA != null && m.scoreB != null
export const roundDone = (r: TRound) => r.matches.every(isDone)
export const teamA = (m: TMatch) => [m.a1, m.a2]
export const teamB = (m: TMatch) => [m.b1, m.b2]
export const openRounds = (t: Tournament) => t.rounds.slice(0, t.current + 1)
export const doneMatches = (t: Tournament) => openRounds(t).flatMap(r => r.matches.filter(isDone))
export const plannedRounds = (t: Tournament) => (t.format === 'CLASSIC' || t.format === 'TEAM' ? t.rounds.length : null)

/** Кортов в работе: не больше доступных и не больше, чем игроков на четвёрки. До 7 игроков — 1 корт. */
export const courtsFor = (players: number, available: number) => Math.max(1, Math.min(available, Math.floor(players / 4)))

/** Счёт матча корректен: сумма равна числу очков матча. */
export const validScore = (a: number | null | undefined, b: number | null | undefined, points: number) =>
  a != null && b != null && a >= 0 && b >= 0 && a + b === points

/** Уверенная победа: очки победителя больше чем вдвое превышают очки проигравшего. */
export const confidentWin = (winner: number, loser: number) => winner > 2 * loser

// ---------- История встреч ----------

const grid = (n: number, v: number) => Array.from({ length: n }, () => new Array<number>(n).fill(v))

interface History {
  partner: number[][]
  opponent: number[][]
  rests: number[]
  lastRest: number[]
  // Последний раунд, где пара была партнёрами / соперниками — чтобы не повторять только что сыгранное
  lastPartner: number[][]
  lastOpponent: number[][]
  size: number
}

function historyOf(n: number, rounds: TRound[]): History {
  const h: History = {
    partner: grid(n, 0), opponent: grid(n, 0), rests: new Array(n).fill(0), lastRest: new Array(n).fill(-1),
    lastPartner: grid(n, -9), lastOpponent: grid(n, -9), size: rounds.length,
  }
  rounds.forEach((round, r) => {
    for (const p of round.resting) { h.rests[p]++; h.lastRest[p] = r }
    for (const m of round.matches) {
      h.partner[m.a1][m.a2]++; h.partner[m.a2][m.a1]++
      h.partner[m.b1][m.b2]++; h.partner[m.b2][m.b1]++
      h.lastPartner[m.a1][m.a2] = r; h.lastPartner[m.a2][m.a1] = r
      h.lastPartner[m.b1][m.b2] = r; h.lastPartner[m.b2][m.b1] = r
      for (const x of teamA(m)) for (const y of teamB(m)) {
        h.opponent[x][y]++; h.opponent[y][x]++; h.lastOpponent[x][y] = r; h.lastOpponent[y][x] = r
      }
    }
  })
  return h
}

/** Кто отдыхает: меньше всего отдыхавшие, при равенстве — дольше не отдыхавшие; дальше по tieBreak. */
function chooseResting(n: number, playing: number, h: History, tieBreak: (i: number) => number): number[] {
  const ids = Array.from({ length: n }, (_, i) => i)
  ids.sort((x, y) => h.rests[x] - h.rests[y] || h.lastRest[x] - h.lastRest[y] || tieBreak(x) - tieBreak(y))
  return ids.slice(0, n - playing)
}

/** recent — штраф за партнёров/соперников прямо из предыдущего раунда. */
interface Weights { partner: number; opponent: number; balance: number; recent: number }

function recentCost(a1: number, a2: number, b1: number, b2: number, h: History): number {
  const last = h.size - 1
  if (last < 0) return 0
  let c = 0
  if (h.lastPartner[a1][a2] === last) c += 1
  if (h.lastPartner[b1][b2] === last) c += 1
  for (const x of [a1, a2]) for (const y of [b1, b2]) if (h.lastOpponent[x][y] === last) c += 0.25
  return c
}

function matchCost(a1: number, a2: number, b1: number, b2: number, h: History, r: number[], w: Weights): number {
  return w.partner * (h.partner[a1][a2] + h.partner[b1][b2]) +
    w.opponent * (h.opponent[a1][b1] + h.opponent[a1][b2] + h.opponent[a2][b1] + h.opponent[a2][b2]) +
    w.balance * Math.abs((r[a1] + r[a2]) - (r[b1] + r[b2])) / 2 +
    w.recent * recentCost(a1, a2, b1, b2, h)
}

/** Лучшее разбиение четвёрки на две пары. */
function bestSplit(q: number[], court: number, h: History, r: number[], w: Weights): [TMatch, number] {
  const options = [match(court, q[0], q[1], q[2], q[3]), match(court, q[0], q[2], q[1], q[3]), match(court, q[0], q[3], q[1], q[2])]
  let best = options[0]
  let bestCost = Infinity
  for (const m of options) {
    const c = matchCost(m.a1, m.a2, m.b1, m.b2, h, r, w)
    if (c < bestCost) { bestCost = c; best = m }
  }
  return [best, bestCost]
}

function chunked<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Раскладка играющих по кортам и парам с минимальной «ценой». */
function arrange(playing: number[], h: History, r: number[], w: Weights, rnd: Rng, maxTries = 1500): TMatch[] {
  let best: TMatch[] = []
  let bestCost = Number.MAX_VALUE
  const tries = playing.length <= 4 ? 1 : maxTries
  for (let k = 0; k < tries; k++) {
    const order = tries === 1 ? playing : rnd.shuffled(playing)
    let cost = 0
    const matches = chunked(order, 4).map((q, c) => { const [m, mc] = bestSplit(q, c, h, r, w); cost += mc; return m })
    if (cost < bestCost) { bestCost = cost; best = matches }
  }
  // Корты по порядку: сильнейшие пары — на корте 1
  const strength = (m: TMatch) => r[m.a1] + r[m.a2] + r[m.b1] + r[m.b2]
  return best.slice().sort((x, y) => strength(y) - strength(x)).map((m, i) => ({ ...m, court: i }))
}

const FLEX_WEIGHTS: Weights = { partner: 100, opponent: 10, balance: 15, recent: 40 }
const CLASSIC_WEIGHTS: Weights = { partner: 1000, opponent: 10, balance: 2, recent: 400 }

function flexRound(t: Tournament, rounds: TRound[], ratings: number[], weights: Weights, seed: number = t.id + rounds.length, tries = 1500): TRound {
  const n = t.players.length
  const h = historyOf(n, rounds)
  const rnd = new Rng(seed)
  const tie = Array.from({ length: n }, () => rnd.nextDouble())
  const resting = chooseResting(n, t.courts * 4, h, i => tie[i])
  const playing = Array.from({ length: n }, (_, i) => i).filter(i => !resting.includes(i))
  return { matches: arrange(playing, h, ratings, weights, rnd, tries), resting: resting.slice().sort((a, b) => a - b) }
}

/** Сумма разницы сил пар в раундах. */
const balanceCost = (rounds: TRound[], r: number[]) =>
  rounds.reduce((s, round) => s + round.matches.reduce((x, m) => x + Math.abs((r[m.a1] + r[m.a2]) - (r[m.b1] + r[m.b2])), 0), 0)

/** Повторы партнёров и соперников в расписании. */
function scheduleCost(n: number, rounds: TRound[]): [number, number] {
  const h = historyOf(n, rounds)
  let partner = 0, opponent = 0
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    partner += Math.max(0, h.partner[i][j] - 1)
    opponent += Math.max(0, h.opponent[i][j] - 2)
  }
  return [partner, opponent]
}

/**
 * Флекс: следующий раунд выбирается с расчётом на весь цикл («каждый с каждым»). Из нескольких вариантов
 * оставшейся части цикла берётся лучший (меньше повторов партнёров, ровнее пары, меньше повторов соперников).
 */
function flexPlannedRound(t: Tournament, rounds: TRound[], ratings: number[]): TRound {
  const n = t.players.length
  const cycle = Math.max(1, Math.ceil(n * (n - 1) / 2 / (2 * t.courts)))
  const remaining = cycle - rounds.length % cycle
  let best: TRound | null = null
  let bestKey: [number, number, number] = [Number.MAX_SAFE_INTEGER, Number.MAX_VALUE, Number.MAX_SAFE_INTEGER]
  const attempts = n <= 4 ? 1 : 40
  for (let attempt = 0; attempt < attempts; attempt++) {
    const plan = rounds.slice()
    for (let k = 0; k < remaining; k++) {
      plan.push(flexRound(t, plan, ratings, FLEX_WEIGHTS, t.id * 7919 + rounds.length * 131 + attempt * 1009 + plan.length, 300))
    }
    const [partner, opponent] = scheduleCost(n, plan)
    const key: [number, number, number] = [partner, balanceCost(plan.slice(rounds.length), ratings), opponent]
    if (key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] - 1e-9 ||
      (Math.abs(key[1] - bestKey[1]) < 1e-9 && key[2] < bestKey[2])))) {
      bestKey = key; best = plan[rounds.length]
    }
  }
  return best!
}

function mexicanoRound(t: Tournament, rounds: TRound[], ranking: number[]): TRound {
  const n = t.players.length
  const h = historyOf(n, rounds)
  const place = new Map(ranking.map((p, i) => [p, i]))
  // При равном отдыхе отдыхает тот, кто ниже в таблице
  const resting = chooseResting(n, t.courts * 4, h, i => -(place.get(i) ?? 0))
  const playing = ranking.filter(p => !resting.includes(p))
  const first = rounds.length === 0
  const matches = chunked(playing, 4).map((q, c) => first ? match(c, q[0], q[3], q[1], q[2]) : match(c, q[0], q[2], q[1], q[3]))
  return { matches, resting: resting.slice().sort((a, b) => a - b) }
}

/** Расписание полного круга. prev — уже сыгранные круги: учитываются для ротации отдыха и стыка кругов. */
function classicSchedule(t: Tournament, prev: TRound[] = []): TRound[] {
  const salt = prev.length
  const n = t.players.length
  const pairs = n * (n - 1) / 2
  const perRound = 2 * t.courts
  const total = Math.max(1, Math.ceil(pairs / perRound))
  const minRepeats = Math.max(0, total * perRound - pairs)
  const ratings = t.players.map(p => p.rating)
  let best: TRound[] = []
  let bestCost: [number, number] = [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]
  const prevH = prev.length === 0 ? null : historyOf(n, prev)
  for (let attempt = 0; attempt < 80; attempt++) {
    const rounds: TRound[] = []
    for (let k = 0; k < total; k++) {
      rounds.push(flexRound(t, prev.concat(rounds), ratings, CLASSIC_WEIGHTS, t.id * 7919 + salt * 104729 + attempt * 1009 + rounds.length, 400))
    }
    // Повторы — внутри нового круга; стык с прошлым кругом — штраф за повтор пар последнего раунда
    const seam = prevH == null ? 0 : rounds[0].matches.reduce((s, m) =>
      s + (prevH.lastPartner[m.a1][m.a2] === prevH.size - 1 ? 1 : 0) + (prevH.lastPartner[m.b1][m.b2] === prevH.size - 1 ? 1 : 0), 0)
    const sc = scheduleCost(n, rounds)
    const cost: [number, number] = [sc[0] + seam, sc[1]]
    if (cost[0] < bestCost[0] || (cost[0] === bestCost[0] && cost[1] < bestCost[1])) { best = rounds; bestCost = cost }
    if (bestCost[0] <= minRepeats && bestCost[1] === 0) break
  }
  return best
}

/** Пары для командного формата: сильнейший с самым слабым, второй с предпоследним и т. д. */
export function balancedTeams(players: TPlayer[]): [number, number][] {
  const order = players.map((_, i) => i).sort((x, y) => players[y].rating - players[x].rating)
  return Array.from({ length: Math.floor(order.length / 2) }, (_, i) => [order[i], order[order.length - 1 - i]] as [number, number])
}

function teamSchedule(t: Tournament): TRound[] {
  const teams = balancedTeams(t.players)
  const slots: (number | null)[] = teams.map((_, i) => i)
  if (slots.length % 2 === 1) slots.push(null)
  const m = slots.length
  const rounds: TRound[] = []
  // Круговая система (метод «карусели»): первый на месте, остальные вращаются
  for (let k = 0; k < m - 1; k++) {
    const pairs: [number, number][] = []
    for (let i = 0; i < m / 2; i++) {
      const x = slots[i], y = slots[m - 1 - i]
      if (x != null && y != null) pairs.push([x, y])
    }
    // Если матчей больше, чем кортов, — делим на подраунды
    for (const chunk of chunked(pairs, t.courts)) {
      const matches = chunk.map(([x, y], c) => match(c, teams[x][0], teams[x][1], teams[y][0], teams[y][1]))
      const playing = new Set(matches.flatMap(mm => [...teamA(mm), ...teamB(mm)]))
      rounds.push({ matches, resting: t.players.map((_, i) => i).filter(i => !playing.has(i)) })
    }
    const last = slots.splice(m - 1, 1)[0]
    slots.splice(1, 0, last)
  }
  return rounds
}

/** Новый турнир: для CLASSIC/TEAM — всё расписание сразу, для FLEX/MEXICANO — первый раунд. */
export function newTournament(format: TFormat, points: number, availableCourts: number, mode: string, players: TPlayer[], now = Date.now()): Tournament {
  const base: Tournament = { id: now, format, points, courts: courtsFor(players.length, availableCourts), mode, players, rounds: [], current: 0, finishedAt: null }
  const ratings = players.map(p => p.rating)
  let rounds: TRound[]
  switch (format) {
    case 'FLEX': rounds = [flexPlannedRound(base, [], ratings)]; break
    case 'MEXICANO': rounds = [mexicanoRound(base, [], players.map((_, i) => i).sort((x, y) => players[y].rating - players[x].rating))]; break
    case 'CLASSIC': rounds = classicSchedule(base); break
    case 'TEAM': rounds = teamSchedule(base); break
  }
  return { ...base, rounds }
}

/** Переход к следующему раунду (текущий должен быть сыгран). */
export function nextRound(t: Tournament, ratings: number[], ranking: number[]): Tournament {
  switch (t.format) {
    case 'FLEX': return { ...t, rounds: [...t.rounds, flexPlannedRound(t, t.rounds, ratings)], current: t.current + 1 }
    case 'MEXICANO': return { ...t, rounds: [...t.rounds, mexicanoRound(t, t.rounds, ranking)], current: t.current + 1 }
    default:
      if (t.current < t.rounds.length - 1) return { ...t, current: t.current + 1 }
      // Расписание исчерпано — продолжаем новым кругом (для классики — другой вариант пар)
      return { ...t, rounds: [...t.rounds, ...(t.format === 'CLASSIC' ? classicSchedule(t, t.rounds) : teamSchedule(t))], current: t.current + 1 }
  }
}

/** Раундов в полном круге: каждый с каждым в паре (Американо) / каждая команда с каждой (командный). */
export function cycleLength(t: Tournament): number {
  if (t.format === 'TEAM') return teamSchedule(t).length
  const n = t.players.length
  return Math.max(1, Math.ceil(Math.floor(n * (n - 1) / 2) / (2 * t.courts)))
}

/** Сколько полных кругов завершено к концу раунда upTo (учитываются только полностью сыгранные раунды). */
export function cyclesCompleted(t: Tournament, upTo: number): number {
  if (upTo < 0) return 0
  const rounds = t.rounds.slice(0, upTo + 1)
  if (!rounds.every(roundDone)) return cyclesCompleted(t, upTo - 1)
  if (t.format === 'FLEX') {
    const n = t.players.length
    const cnt = grid(n, 0)
    for (const r of rounds) for (const m of r.matches) { cnt[m.a1][m.a2]++; cnt[m.a2][m.a1]++; cnt[m.b1][m.b2]++; cnt[m.b2][m.b1]++ }
    let min = Number.MAX_SAFE_INTEGER
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) min = Math.min(min, cnt[i][j])
    return min === Number.MAX_SAFE_INTEGER ? 0 : min
  }
  return Math.floor(rounds.length / cycleLength(t))
}

/** Текущий раунд сыгран и закрыл очередной полный круг — время предложить завершить или продолжить. */
export const cycleJustCompleted = (t: Tournament) =>
  roundDone(t.rounds[t.current]) && cyclesCompleted(t, t.current) > cyclesCompleted(t, t.current - 1)

/** Записать счёт матча. */
export function withScore(t: Tournament, round: number, matchIndex: number, a: number | null, b: number | null): Tournament {
  const rounds = t.rounds.slice()
  const r = rounds[round]
  const matches = r.matches.slice()
  matches[matchIndex] = { ...matches[matchIndex], scoreA: a, scoreB: b }
  rounds[round] = { ...r, matches }
  return { ...t, rounds }
}

/** Завершение: несыгранные раунды и матчи без счёта отбрасываются. */
export function finish(t: Tournament, now = Date.now()): Tournament {
  const played = openRounds(t).map(r => ({ ...r, matches: r.matches.filter(isDone) })).filter(r => r.matches.length > 0)
  return { ...t, rounds: played, current: Math.max(0, played.length - 1), finishedAt: now }
}

// ---------- Рейтинг ----------

/** Рейтинги после всех сыгранных матчей (каждый матч — как сет). baseSets — опыт игроков до турнира. */
export function tournamentRatings(t: Tournament, baseSets: number[]): number[] {
  const mode = parseMode(t.mode)
  let ratings = t.players.map(p => p.rating)
  const played = baseSets.slice()
  for (const m of doneMatches(t)) {
    ratings = calculate(ratings, { a: m.a1, b: m.a2, c: m.b1, d: m.b2, scoreA: m.scoreA!, scoreB: m.scoreB! }, mode, played)
    for (const p of [...teamA(m), ...teamB(m)]) played[p]++
  }
  return ratings
}

/** Опыт по имени: сеты в сохранённых играх + матчи завершённых турниров (для «надёжности» Playtomic). */
export function experienceFor(names: string[], games: SavedGame[], tournaments: Tournament[]): number[] {
  const base = previousSets(names, games)
  const extra = new Map<string, number>()
  for (const t of tournaments) for (const m of doneMatches(t)) for (const p of [...teamA(m), ...teamB(m)]) {
    const k = t.players[p].name.trim().toLowerCase()
    extra.set(k, (extra.get(k) ?? 0) + 1)
  }
  return names.map((n, i) => base[i] + (extra.get(n.trim().toLowerCase()) ?? 0))
}

// ---------- Таблица ----------

export interface TStanding {
  player: number
  played: number; wins: number; draws: number; losses: number
  pointsFor: number; pointsAgainst: number
  confident: number; maxStreak: number
  avgOpponent: number; rests: number
  ratingStart: number; ratingNow: number
  diff: number
}

/**
 * Таблица по порядку Lunda: победы → разница очков → победы в личных встречах → разница в личных встречах →
 * набранные очки → уверенные победы → максимальная серия побед → средний рейтинг соперников → рейтинг.
 */
export function standings(t: Tournament, ratingsNow: number[]): TStanding[] {
  const n = t.players.length
  const z = () => new Array<number>(n).fill(0)
  const played = z(), wins = z(), draws = z(), losses = z(), pf = z(), pa = z(), conf = z(), streak = z(), maxStreak = z()
  const oppSum = z(), oppCnt = z(), rests = z()
  for (const r of openRounds(t)) {
    for (const p of r.resting) rests[p]++
    for (const m of r.matches.filter(isDone)) {
      const side = (team: number[], opp: number[], my: number, their: number) => {
        for (const p of team) {
          played[p]++; pf[p] += my; pa[p] += their
          for (const o of opp) { oppSum[p] += t.players[o].rating; oppCnt[p]++ }
          if (my > their) { wins[p]++; streak[p]++; maxStreak[p] = Math.max(maxStreak[p], streak[p]); if (confidentWin(my, their)) conf[p]++ }
          else if (my < their) { losses[p]++; streak[p] = 0 }
          else { draws[p]++; streak[p] = 0 }
        }
      }
      side(teamA(m), teamB(m), m.scoreA!, m.scoreB!)
      side(teamB(m), teamA(m), m.scoreB!, m.scoreA!)
    }
  }
  const rows: TStanding[] = Array.from({ length: n }, (_, i) => ({
    player: i, played: played[i], wins: wins[i], draws: draws[i], losses: losses[i], pointsFor: pf[i], pointsAgainst: pa[i],
    confident: conf[i], maxStreak: maxStreak[i], avgOpponent: oppCnt[i] > 0 ? oppSum[i] / oppCnt[i] : 0, rests: rests[i],
    ratingStart: t.players[i].rating, ratingNow: ratingsNow[i] ?? t.players[i].rating, diff: pf[i] - pa[i],
  }))
  const primary = rows.slice().sort((x, y) => y.wins - x.wins || y.diff - x.diff)
  const result: TStanding[] = []
  let i = 0
  while (i < primary.length) {
    let j = i
    while (j + 1 < primary.length && primary[j + 1].wins === primary[i].wins && primary[j + 1].diff === primary[i].diff) j++
    const group = primary.slice(i, j + 1)
    if (group.length === 1) result.push(group[0])
    else {
      const ids = new Set(group.map(s => s.player))
      const h2hWins = new Map<number, number>(), h2hDiff = new Map<number, number>()
      for (const m of doneMatches(t)) {
        const side = (team: number[], opp: number[], my: number, their: number) => {
          for (const p of team.filter(x => ids.has(x))) if (opp.some(x => ids.has(x))) {
            if (my > their) h2hWins.set(p, (h2hWins.get(p) ?? 0) + 1)
            h2hDiff.set(p, (h2hDiff.get(p) ?? 0) + (my - their))
          }
        }
        side(teamA(m), teamB(m), m.scoreA!, m.scoreB!)
        side(teamB(m), teamA(m), m.scoreB!, m.scoreA!)
      }
      const hw = (s: TStanding) => h2hWins.get(s.player) ?? 0
      const hd = (s: TStanding) => h2hDiff.get(s.player) ?? 0
      result.push(...group.slice().sort((x, y) =>
        hw(y) - hw(x) || hd(y) - hd(x) || y.pointsFor - x.pointsFor || y.confident - x.confident ||
        y.maxStreak - x.maxStreak || y.avgOpponent - x.avgOpponent || y.ratingNow - x.ratingNow))
    }
    i = j + 1
  }
  return result
}

export const TIEBREAK_ORDER = [
  'Победы',
  'Разница очков (Δ)',
  'Победы в личных встречах',
  'Разница очков (Δ) в личных встречах',
  'Набранные очки',
  'Количество «уверенных побед» — счёт победителя больше чем вдвое превышает счёт проигравшего',
  'Максимальная серия побед',
  'Средний рейтинг соперников',
  'Рейтинг',
]

// ---------- Хранение (формат JSON как в Android-версии — для будущего переноса данных) ----------

export function tournamentToJson(t: Tournament): unknown {
  return {
    id: t.id, format: t.format, points: t.points, courts: t.courts, mode: t.mode, current: t.current, finishedAt: t.finishedAt ?? 0,
    players: t.players.map(p => ({ name: p.name, rating: p.rating })),
    rounds: t.rounds.map(r => ({
      resting: r.resting,
      matches: r.matches.map(m => ({ c: m.court, a1: m.a1, a2: m.a2, b1: m.b1, b2: m.b2, sa: m.scoreA ?? -1, sb: m.scoreB ?? -1 })),
    })),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function tournamentFromJson(o: any): Tournament {
  return {
    id: Number(o.id), format: o.format as TFormat, points: Number(o.points), courts: Number(o.courts), mode: String(o.mode),
    players: (o.players as any[]).map(p => ({ name: String(p.name), rating: Number(p.rating) })),
    rounds: (o.rounds as any[]).map(r => ({
      resting: (r.resting as any[]).map(Number),
      matches: (r.matches as any[]).map(m => ({
        court: m.c, a1: m.a1, a2: m.a2, b1: m.b1, b2: m.b2,
        scoreA: m.sa >= 0 ? m.sa : null, scoreB: m.sb >= 0 ? m.sb : null,
      })),
    })),
    current: Number(o.current), finishedAt: Number(o.finishedAt) > 0 ? Number(o.finishedAt) : null,
  }
}

// ---------- Текст для отправки ----------

export function tournamentText(t: Tournament, table: TStanding[]): string {
  const nl = '\r\n'
  const out: string[] = []
  const line = (s = '') => out.push(s)
  const name = (i: number) => t.players[i].name
  const signedInt = (v: number) => (v > 0 ? '+' : '') + v
  const rounds = openRounds(t).filter(r => r.matches.some(isDone))
  line('🏆 ТУРНИР ПО ПАДЕЛУ')
  line(`${FORMAT_INFO[t.format].title} · ${formatDate(t.id)}`)
  line(`Очков в матче: ${t.points} · участников: ${t.players.length} · раундов: ${rounds.length} · кортов: ${t.courts}`)
  line(`Модель рейтинга: ${modeLabel(t.mode)}`)
  line()
  line('ИТОГИ')
  table.forEach((s, i) => {
    const place = s.played === 0 ? `${i + 1}.` : i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`
    const dr = s.draws > 0 ? `, ничьих ${s.draws}` : ''
    line(`${place} ${name(s.player)} — побед ${s.wins} из ${s.played}${dr}, разница ${signedInt(s.diff)}, очки ${s.pointsFor}`)
  })
  line()
  line('РЕЙТИНГ (до → после)')
  for (const s of table) {
    const d = s.ratingNow - s.ratingStart
    line(`${name(s.player)}: ${fmt(s.ratingStart)} → ${fmt(s.ratingNow)} (${Math.abs(d) < 0.005 ? '±0.00' : signed(d)})`)
  }
  line()
  line('РАУНДЫ')
  for (const r of rounds) {
    const ri = t.rounds.indexOf(r)
    line()
    line(`Раунд ${ri + 1}` + (r.matches.length === 1 ? ` · корт ${r.matches[0].court + 1}` : ''))
    for (const m of r.matches) {
      const court = r.matches.length > 1 ? `Корт ${m.court + 1}: ` : ''
      const score = isDone(m) ? `${m.scoreA}:${m.scoreB}` : '—'
      line(`  ${court}${name(m.a1)} + ${name(m.a2)}  ${score}  ${name(m.b1)} + ${name(m.b2)}`)
    }
    if (r.resting.length) line('  Отдых: ' + r.resting.map(name).join(', '))
  }
  line()
  line('Места определяются по порядку: ' + TIEBREAK_ORDER.map(s => { const x = s.split(' —')[0]; return x[0].toLowerCase() + x.slice(1) }).join(' → ') + '.')
  line('Padel Rating Tracker')
  return out.join(nl) + nl
}
