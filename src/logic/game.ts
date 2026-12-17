import { fmt, formatDate, modeLabel, signed, type Player, type SavedGame, type SetResult } from './rating'

export const defaultPlayers = (): Player[] => [1, 2, 3, 4].map(i => ({ name: `Игрок ${i}`, initial: 4, rating: 4 }))

export const setTeamsText = (g: { players: Player[] }, s: SetResult) =>
  `${g.players[s.a].name} + ${g.players[s.b].name} — ${g.players[s.c].name} + ${g.players[s.d].name}`

// Переносы строк CRLF, чтобы файл корректно открывался везде
export function gameText(g: SavedGame): string {
  const nl = '\r\n'
  let sb = 'Padel Rating Tracker' + nl
  sb += 'Дата: ' + formatDate(g.time) + nl
  sb += 'Модель: ' + modeLabel(g.mode) + nl + nl
  sb += 'Игроки (старт → итог):' + nl
  g.players.forEach((p, i) => { sb += `${i + 1}. ${p.name}: ${fmt(p.initial)} → ${fmt(p.rating)} (${signed(p.rating - p.initial)})` + nl })
  sb += nl + 'Сеты:' + nl
  if (g.sets.length === 0) sb += 'нет сетов' + nl
  g.sets.forEach((s, i) => { sb += `${i + 1}. ${setTeamsText(g, s)}: ${s.scoreA}:${s.scoreB}` + nl })
  return sb
}
