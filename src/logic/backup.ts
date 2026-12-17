// Резервная копия / перенос данных между телефонами (Android ⇄ iPhone).
// Формат файла одинаковый в обеих версиях — JSON с теми же полями, что в хранилище приложения.
import { parseMode, type Player, type RatingMode, type SavedGame, type SetResult } from './rating'
import { gameFromJson, gameToJson, playerFromJson, playerToJson, setFromJson, setToJson } from './storage'
import { tournamentFromJson, tournamentToJson, type Tournament } from './tournament'

export const BACKUP_APP = 'padel-rating'
export const BACKUP_FORMAT = 1

export interface AppData {
  mode: RatingMode
  players: Player[]
  sets: SetResult[]
  games: SavedGame[]
  active: Tournament | null
  finished: Tournament[]
}

export function backupToJson(d: AppData, source: string, now = Date.now()): string {
  return JSON.stringify({
    app: BACKUP_APP, format: BACKUP_FORMAT, source, exportedAt: now,
    mode: d.mode,
    players: d.players.map(playerToJson),
    sets: d.sets.map(setToJson),
    games: d.games.map(gameToJson),
    tournament_active: d.active ? tournamentToJson(d.active) : null,
    tournaments_done: d.finished.map(tournamentToJson),
  }, null, 1)
}

export interface Backup extends AppData { source: string; exportedAt: number }

/** Разбор файла копии. Бросает Error с понятным текстом, если файл не тот. */
export function parseBackup(text: string): Backup {
  let o: any
  try { o = JSON.parse(text.replace(/^﻿/, '')) } catch { throw new Error('Файл не похож на копию Padel Rating (это не JSON).') }
  if (!o || o.app !== BACKUP_APP) throw new Error('Это не файл копии Padel Rating.')
  if (typeof o.format !== 'number' || o.format > BACKUP_FORMAT) throw new Error('Копия сделана более новой версией приложения — обновите приложение.')
  try {
    const players = Array.isArray(o.players) ? (o.players as any[]).map(playerFromJson) : []
    return {
      source: String(o.source ?? ''), exportedAt: Number(o.exportedAt ?? 0),
      mode: parseMode(o.mode),
      players: players.length === 4 ? players : [],
      sets: players.length === 4 && Array.isArray(o.sets) ? (o.sets as any[]).map(setFromJson) : [],
      games: Array.isArray(o.games) ? (o.games as any[]).map(gameFromJson) : [],
      active: o.tournament_active ? tournamentFromJson(o.tournament_active) : null,
      finished: Array.isArray(o.tournaments_done) ? (o.tournaments_done as any[]).map(tournamentFromJson) : [],
    }
  } catch { throw new Error('Файл копии повреждён — не удалось прочитать данные.') }
}

export interface MergeResult {
  data: AppData
  addedGames: number
  addedTournaments: number
  tookCurrentGame: boolean
  tookActive: boolean
  skippedActive: boolean
}

const finishedOrder = (t: Tournament) => t.finishedAt ?? t.id

/**
 * «Добавить к моим»: сохранённые игры и прошедшие турниры объединяются без дублей (по времени/id).
 * Текущая игра и идущий турнир берутся из файла, только если своих нет. Модель расчёта — своя.
 */
export function mergeBackup(local: AppData, incoming: AppData): MergeResult {
  const gameTimes = new Set(local.games.map(g => g.time))
  const newGames = incoming.games.filter(g => !gameTimes.has(g.time))
  const tIds = new Set([...local.finished.map(t => t.id), ...(local.active ? [local.active.id] : [])])
  const newTournaments = incoming.finished.filter(t => !tIds.has(t.id))
  const tookCurrentGame = local.sets.length === 0 && incoming.sets.length > 0 && incoming.players.length === 4
  const tookActive = local.active == null && incoming.active != null && !tIds.has(incoming.active.id)
  const skippedActive = !tookActive && incoming.active != null && incoming.active.id !== local.active?.id
  return {
    data: {
      mode: local.mode,
      players: tookCurrentGame ? incoming.players : local.players,
      sets: tookCurrentGame ? incoming.sets : local.sets,
      games: [...local.games, ...newGames].sort((a, b) => b.time - a.time),
      active: tookActive ? incoming.active : local.active,
      finished: [...local.finished, ...newTournaments].sort((a, b) => finishedOrder(b) - finishedOrder(a)),
    },
    addedGames: newGames.length,
    addedTournaments: newTournaments.length,
    tookCurrentGame, tookActive, skippedActive,
  }
}

const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many

/** Что в файле — для окна подтверждения */
export function backupSummary(b: AppData): string {
  const parts = [
    `${b.games.length} ${plural(b.games.length, 'сохранённая игра', 'сохранённые игры', 'сохранённых игр')}`,
    `${b.finished.length} ${plural(b.finished.length, 'прошедший турнир', 'прошедших турнира', 'прошедших турниров')}`,
  ]
  if (b.sets.length > 0) parts.push(`текущая игра (${b.sets.length} ${plural(b.sets.length, 'сет', 'сета', 'сетов')})`)
  if (b.active) parts.push('идущий турнир')
  return parts.join(', ')
}

export function mergeReport(r: MergeResult): string {
  const parts: string[] = []
  parts.push(`добавлено игр: ${r.addedGames}, турниров: ${r.addedTournaments}`)
  if (r.tookCurrentGame) parts.push('текущая игра взята из файла')
  if (r.tookActive) parts.push('идущий турнир взят из файла')
  if (r.skippedActive) parts.push('идущий турнир из файла пропущен — у вас уже идёт свой')
  return 'Копия загружена: ' + parts.join('; ') + '.'
}
