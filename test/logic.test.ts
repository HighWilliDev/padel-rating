// Перенос JVM-тестов Android-версии (TournamentTest.kt) + проверки модели рейтинга.
import { describe, expect, it } from 'vitest'
import { Rng } from '../src/logic/random'
import { calculate, fmt, recalculate, type Player } from '../src/logic/rating'
import {
  balancedTeams, cycleJustCompleted, cycleLength, FORMATS, newTournament, nextRound, openRounds, standings,
  tournamentFromJson, tournamentRatings, tournamentText, tournamentToJson, withScore, finish,
  type TFormat, type Tournament, type TRound,
} from '../src/logic/tournament'

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, rating: 3.0 + (i % 5) * 0.4 }))
const rankingOf = (t: Tournament) => { const r = tournamentRatings(t, t.players.map(() => 0)); return [r, standings(t, r).map(s => s.player)] as const }

function playOut(t0: Tournament, rounds: number, rnd: Rng): Tournament {
  let t = t0
  for (let r = 0; r < rounds; r++) {
    t.rounds[t.current].matches.forEach((_, mi) => { const a = rnd.nextInt(0, t.points + 1); t = withScore(t, t.current, mi, a, t.points - a) })
    if (r < rounds - 1) { const [ratings, ranking] = rankingOf(t); t = nextRound(t, ratings, ranking) }
  }
  return t
}

function checkRound(t: Tournament, r: TRound) {
  const ids = [...r.matches.flatMap(m => [m.a1, m.a2, m.b1, m.b2]), ...r.resting]
  expect(new Set(ids)).toEqual(new Set(t.players.map((_, i) => i)))
  expect(ids.length).toBe(t.players.length)
  expect(r.matches.length).toBe(t.courts)
}

function stats(t: Tournament) {
  const n = t.players.length
  const partner = new Map<string, number>()
  const rests = new Array(n).fill(0)
  for (const r of openRounds(t)) {
    r.resting.forEach(p => rests[p]++)
    for (const m of r.matches) for (const [x, y] of [[m.a1, m.a2], [m.b1, m.b2]]) {
      const k = `${Math.min(x, y)}-${Math.max(x, y)}`; partner.set(k, (partner.get(k) ?? 0) + 1)
    }
  }
  const repeats = [...partner.values()].reduce((s, v) => s + Math.max(0, v - 1), 0)
  return { rests: [Math.min(...rests), Math.max(...rests)], repeats, distinct: partner.size, pairs: n * (n - 1) / 2 }
}

describe('рейтинг', () => {
  it('равные пары: победа +0.035, поражение −0.035', () => {
    const r = calculate([4, 4, 4, 4], { a: 0, b: 1, c: 2, d: 3, scoreA: 6, scoreB: 4 }, 'LUNDA_MODEL', [0, 0, 0, 0])
    expect(fmt(r[0])).toBe('4.04'); expect(r[0] - 4).toBeCloseTo(0.035, 6); expect(r[2] - 4).toBeCloseTo(-0.035, 6)
  })
  it('ничья равных пар не меняет рейтинг', () => {
    const r = calculate([4, 4, 4, 4], { a: 0, b: 1, c: 2, d: 3, scoreA: 4, scoreB: 4 }, 'LUNDA_MODEL', [0, 0, 0, 0])
    expect(r).toEqual([4, 4, 4, 4])
  })
  it('Playtomic: новичок втрое быстрее, после 20 сетов — базовый шаг', () => {
    const fresh = calculate([4, 4, 4, 4], { a: 0, b: 1, c: 2, d: 3, scoreA: 6, scoreB: 4 }, 'PLAYTOMIC', [0, 20, 0, 20])
    expect(fresh[0] - 4).toBeCloseTo(0.105, 6); expect(fresh[1] - 4).toBeCloseTo(0.035, 6)
  })
  it('пересчёт игры от стартовых значений', () => {
    const ps: Player[] = [0, 1, 2, 3].map(i => ({ name: `И${i}`, initial: 4, rating: 4 }))
    const out = recalculate(ps, [{ a: 0, b: 1, c: 2, d: 3, scoreA: 6, scoreB: 4 }, { a: 0, b: 2, c: 1, d: 3, scoreA: 3, scoreB: 6 }], 'LUNDA_MODEL')
    expect(out.reduce((s, p) => s + p.rating, 0)).toBeCloseTo(16, 9)
  })
})

describe('турнир', () => {
  it('флекс: отдых равномерный, все на местах', () => {
    for (let n = 4; n <= 13; n++) {
      const t = playOut(newTournament('FLEX', 21, 3, 'LUNDA_MODEL', players(n), 1000 + n), 8, new Rng(n))
      openRounds(t).forEach(r => checkRound(t, r))
      const st = stats(t)
      expect(st.rests[1] - st.rests[0]).toBeLessThanOrEqual(1)
      if (n <= 7) expect(t.courts).toBe(1)
    }
  })
  it('флекс 5 игроков × 5 раундов — без повторов партнёров', () => {
    const t = playOut(newTournament('FLEX', 21, 1, 'LUNDA_MODEL', players(5), 77), 5, new Rng(1))
    expect(stats(t).repeats).toBe(0)
  })
  it('классика: полный круг', () => {
    for (const [n, c, best] of [[4, 1, 0], [5, 1, 0], [6, 1, 1], [7, 1, 1], [8, 2, 0], [9, 2, 0], [12, 3, 0]]) {
      const t0 = newTournament('CLASSIC', 21, c, 'LUNDA_MODEL', players(n), 5000 + n)
      t0.rounds.forEach(r => checkRound(t0, r))
      const st = stats({ ...t0, current: t0.rounds.length - 1 })
      expect(st.repeats, `n=${n}`).toBeLessThanOrEqual(best)
      expect(st.distinct, `n=${n}`).toBe(st.pairs)
    }
    expect(newTournament('CLASSIC', 21, 1, 'LUNDA_MODEL', players(4)).rounds.length).toBe(3)
    expect(newTournament('CLASSIC', 21, 2, 'LUNDA_MODEL', players(8)).rounds.length).toBe(7)
  })
  it('мексикано', () => {
    const t0 = newTournament('MEXICANO', 21, 2, 'LUNDA_MODEL', players(9))
    checkRound(t0, t0.rounds[0])
    const t = playOut(t0, 6, new Rng(3))
    openRounds(t).forEach(r => checkRound(t, r))
  })
  it('командный: постоянные пары, каждая с каждой один раз', () => {
    for (const [n, c] of [[4, 1], [6, 1], [8, 2], [10, 2]]) {
      const t0 = newTournament('TEAM', 21, c, 'LUNDA_MODEL', players(n))
      const teams = new Set(balancedTeams(t0.players).map(([a, b]) => [a, b].sort().join('+')))
      const meetings = t0.rounds.flatMap(r => r.matches).map(m => {
        const x = [m.a1, m.a2].sort().join('+'), y = [m.b1, m.b2].sort().join('+')
        expect(teams.has(x) && teams.has(y)).toBe(true)
        return [x, y].sort().join(' vs ')
      })
      expect(new Set(meetings).size).toBe(meetings.length)
      expect(meetings.length).toBe(teams.size * (teams.size - 1) / 2)
    }
  })
  it('таблица: уверенные победы и порядок', () => {
    let t = newTournament('CLASSIC', 20, 1, 'LUNDA_MODEL', ['A', 'B', 'C', 'D'].map(name => ({ name, rating: 4 })))
    ;[[15, 5], [10, 10], [6, 14]].forEach(([a, b], r) => { t = withScore(t, r, 0, a, b); if (r < 2) t = { ...t, current: r + 1 } })
    const table = standings(t, tournamentRatings(t, [0, 0, 0, 0]))
    expect(table.reduce((s, x) => s + x.confident, 0) / 2).toBe(2)
    for (let i = 1; i < table.length; i++) expect(table[i - 1].wins).toBeGreaterThanOrEqual(table[i].wins)
  })
  it('предложение завершить после полного круга', () => {
    const rnd = new Rng(7)
    for (const f of FORMATS as TFormat[]) for (const n of [4, 5, 6, 8, 9, 12]) {
      if (f === 'TEAM' && n % 2 === 1) continue
      let t = newTournament(f, 21, 2, 'LUNDA_MODEL', players(n), 9000 + n)
      const len = cycleLength(t)
      const offers: number[] = []
      for (let k = 0; k < len * 2 + 6; k++) {
        t.rounds[t.current].matches.forEach((_, mi) => { const a = rnd.nextInt(0, 22); t = withScore(t, t.current, mi, a, 21 - a) })
        if (cycleJustCompleted(t)) offers.push(t.current + 1)
        if (f !== 'TEAM') checkRound(t, t.rounds[t.current])
        const [ratings, ranking] = rankingOf(t); t = nextRound(t, ratings, ranking)
      }
      expect(offers.length, `${f} n=${n}`).toBeGreaterThan(0)
      if (f !== 'FLEX') expect(offers.slice(0, 2)).toEqual([len, 2 * len])
      else expect(offers[0]).toBeLessThanOrEqual(len + Math.floor(len / 3) + 1)
    }
  }, 120_000)
  it('продолжение: ротация на стыке кругов', () => {
    const rnd = new Rng(11)
    for (const f of ['FLEX', 'CLASSIC'] as TFormat[]) for (const n of [4, 5, 6, 7, 8, 9]) {
      let t = newTournament(f, 21, 2, 'LUNDA_MODEL', players(n), 300 + n)
      const len = cycleLength(t)
      for (let k = 0; k < len * 2 + 2; k++) {
        t.rounds[t.current].matches.forEach((_, mi) => { const a = rnd.nextInt(0, 22); t = withScore(t, t.current, mi, a, 21 - a) })
        const [ratings, ranking] = rankingOf(t); t = nextRound(t, ratings, ranking)
      }
      const pairs = (r: TRound) => new Set(r.matches.flatMap(m => [[m.a1, m.a2].sort().join('+'), [m.b1, m.b2].sort().join('+')]))
      for (let r = 1; r <= t.current; r++) {
        const prev = pairs(t.rounds[r - 1])
        expect([...pairs(t.rounds[r])].some(p => prev.has(p)), `${f} n=${n} r=${r}`).toBe(false)
        if (n === 5 || n === 9) expect(t.rounds[r].resting.some(p => t.rounds[r - 1].resting.includes(p)), `${f} n=${n} отдых r=${r}`).toBe(false)
      }
    }
  }, 120_000)
  it('JSON туда-обратно и текст отчёта', () => {
    let t = newTournament('CLASSIC', 21, 1, 'LUNDA_MODEL', ['Андрей', 'Мария', 'Константин', 'Ольга', 'Дмитрий'].map((name, i) => ({ name, rating: 3.5 + i * 0.2 })))
    t = playOut(t, 3, new Rng(3))
    expect(tournamentFromJson(JSON.parse(JSON.stringify(tournamentToJson(t))))).toEqual(t)
    const r = tournamentRatings(t, [0, 0, 0, 0, 0])
    const txt = tournamentText(finish(t), standings(t, r))
    expect(txt).toContain('ИТОГИ'); expect(txt).toContain('Раунд 3 · корт 1'); expect(txt).toContain('🥇')
  })
})
