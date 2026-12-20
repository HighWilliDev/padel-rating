// Хранение в localStorage. Ключи и формат JSON — как в SharedPreferences Android-версии,
// чтобы потом можно было перенести данные между телефонами.
import { defaultPlayers } from './game'
import { parseMode, type Player, type RatingMode, type SavedGame, type SetResult } from './rating'
import { FORMATS, tournamentFromJson, tournamentToJson, type TFormat, type TPlayer, type Tournament } from './tournament'

const P = 'padel.'
const get = (k: string) => { try { return localStorage.getItem(P + k) } catch { return null } }
const put = (k: string, v: string | null) => {
  try { if (v == null) localStorage.removeItem(P + k); else localStorage.setItem(P + k, v) } catch { /* переполнение — игнор */ }
}
function parse<T>(k: string, f: (x: any) => T, fallback: T): T {
  const raw = get(k)
  if (raw == null) return fallback
  try { return f(JSON.parse(raw)) } catch { return fallback }
}

export const playerToJson = (p: Player) => ({ name: p.name, initial: p.initial, rating: p.rating })
export const playerFromJson = (o: any): Player => ({ name: String(o.name), initial: Number(o.initial), rating: Number(o.rating) })
export const setToJson = (s: SetResult) => ({ a: s.a, b: s.b, c: s.c, d: s.d, sa: s.scoreA, sb: s.scoreB })
export const setFromJson = (o: any): SetResult => ({ a: o.a, b: o.b, c: o.c, d: o.d, scoreA: o.sa, scoreB: o.sb })

export const loadPlayers = (): Player[] =>
  parse('players', a => { const ps = (a as any[]).slice(0, 4).map(playerFromJson); if (ps.length !== 4) throw 0; return ps }, defaultPlayers())
export const loadSets = (): SetResult[] => parse('sets', a => (a as any[]).map(setFromJson), [])
export const loadMode = (): RatingMode => parseMode(get('mode'))
export function save(players: Player[], sets: SetResult[], mode: RatingMode) {
  put('players', JSON.stringify(players.map(playerToJson)))
  put('sets', JSON.stringify(sets.map(setToJson)))
  put('mode', mode)
}

export const loadGames = (): SavedGame[] =>
  parse('games', a => (a as any[]).map(gameFromJson), [])
export const gameToJson = (g: SavedGame) => ({ t: g.time, mode: g.mode, players: g.players.map(playerToJson), sets: g.sets.map(setToJson) })
export const gameFromJson = (o: any): SavedGame => ({ time: Number(o.t), mode: String(o.mode), players: (o.players as any[]).map(playerFromJson), sets: (o.sets as any[]).map(setFromJson) })
export const saveGames = (games: SavedGame[]) => put('games', JSON.stringify(games.map(gameToJson)))

export const loadActiveTournament = (): Tournament | null => parse('tournament_active', tournamentFromJson, null)
export const saveActiveTournament = (t: Tournament | null) => put('tournament_active', t ? JSON.stringify(tournamentToJson(t)) : null)
export const loadFinishedTournaments = (): Tournament[] =>
  parse('tournaments_done', a => (a as any[]).flatMap(o => { try { return [tournamentFromJson(o)] } catch { return [] } }), [])
export const saveFinishedTournaments = (list: Tournament[]) => put('tournaments_done', JSON.stringify(list.map(tournamentToJson)))

export const loadScreenTournament = () => get('screen_tournament') === 'true'
export const saveScreenTournament = (v: boolean) => put('screen_tournament', String(v))

// Черновик нового (ещё не начатого) турнира — тот же JSON, что в Android
export interface TournamentDraft { format: TFormat; points: number; courts: number; participants: TPlayer[]; newName: string; newRating: string }
export const draftToJson = (d: TournamentDraft) => ({
  format: d.format, points: String(d.points), courts: d.courts,
  players: d.participants.map(p => ({ name: p.name, rating: p.rating })), newName: d.newName, newRating: d.newRating,
})
export const draftFromJson = (o: any): TournamentDraft => ({
  format: FORMATS.includes(o.format) ? o.format : 'FLEX',
  points: Number.parseInt(o.points) || 21,
  courts: Number(o.courts) || 2,
  participants: (o.players as any[]).map(p => ({ name: String(p.name), rating: Number(p.rating) })),
  newName: String(o.newName ?? ''), newRating: String(o.newRating ?? ''),
})
export const loadTournamentDraft = (): TournamentDraft | null => parse('tournament_draft', draftFromJson, null)
export const saveTournamentDraft = (d: TournamentDraft) => put('tournament_draft', JSON.stringify(draftToJson(d)))
