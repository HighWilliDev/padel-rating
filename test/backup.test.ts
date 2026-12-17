// Резервная копия: формат, объединение, совместимость с файлом Android-версии.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { backupSummary, backupToJson, mergeBackup, parseBackup, type AppData } from '../src/logic/backup'
import { finish, newTournament, withScore, type Tournament } from '../src/logic/tournament'

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url)

function sampleTournament(id: number, finishedAt: number | null): Tournament {
  let t = newTournament('CLASSIC', 21, 2, 'LUNDA_MODEL', [
    { name: 'Аня', rating: 3.1 }, { name: 'Боря', rating: 3.5 }, { name: 'Вика', rating: 2.8 }, { name: 'Гена', rating: 4.0 },
  ], id)
  t = withScore(t, 0, 0, 12, 9)
  return finishedAt != null ? finish(t, finishedAt) : t
}

function sample(): AppData {
  const players = [
    { name: 'Аня', initial: 3.1, rating: 3.135 }, { name: 'Боря', initial: 3.5, rating: 3.535 },
    { name: 'Вика', initial: 2.8, rating: 2.765 }, { name: 'Гена', initial: 4.0, rating: 3.965 },
  ]
  return {
    mode: 'PLAYTOMIC',
    players,
    sets: [{ a: 0, b: 1, c: 2, d: 3, scoreA: 6, scoreB: 4 }],
    games: [{ time: 1765000000000, mode: 'LUNDA_MODEL', players, sets: [{ a: 0, b: 2, c: 1, d: 3, scoreA: 7, scoreB: 5 }] }],
    active: sampleTournament(1765100000000, null),
    finished: [sampleTournament(1764900000000, 1764910000000)],
  }
}

describe('резервная копия', () => {
  it('сохранение и загрузка без потерь', () => {
    const d = sample()
    const b = parseBackup(backupToJson(d, 'web', 1765200000000))
    expect(b.source).toBe('web')
    expect(b.exportedAt).toBe(1765200000000)
    const { source, exportedAt, ...rest } = b
    expect(rest).toEqual(d)
    expect(backupSummary(b)).toBe('1 сохранённая игра, 1 прошедший турнир, текущая игра (1 сет), идущий турнир')
  })

  it('чужие и испорченные файлы отклоняются понятным сообщением', () => {
    expect(() => parseBackup('не json')).toThrow(/не JSON/)
    expect(() => parseBackup('{"a":1}')).toThrow(/не файл копии/)
    expect(() => parseBackup('{"app":"padel-rating","format":99}')).toThrow(/новой версией/)
    expect(() => parseBackup('{"app":"padel-rating","format":1,"games":[{"t":1}]}')).toThrow(/повреждён/)
  })

  it('«Добавить к моим»: без повторов, своё текущее не трогается', () => {
    const mine = sample()
    const other = sample()
    other.mode = 'LUNDA_MODEL'
    other.games = [...other.games, { ...other.games[0], time: 1766000000000 }]
    other.finished = [sampleTournament(1766100000000, 1766110000000), ...other.finished]
    other.active = sampleTournament(1766200000000, null)
    const r = mergeBackup(mine, other)
    expect(r.addedGames).toBe(1)
    expect(r.addedTournaments).toBe(1)
    expect(r.data.games.map(g => g.time)).toEqual([1766000000000, 1765000000000])
    expect(r.data.finished.map(t => t.id)).toEqual([1766100000000, 1764900000000])
    expect(r.data.mode).toBe('PLAYTOMIC')
    expect(r.data.active?.id).toBe(1765100000000)
    expect(r.skippedActive).toBe(true)
    expect(r.tookCurrentGame).toBe(false)
  })

  it('«Добавить к моим» на пустом телефоне берёт текущую игру и турнир из файла', () => {
    const empty: AppData = { mode: 'LUNDA_MODEL', players: sample().players.map(p => ({ ...p, rating: p.initial })), sets: [], games: [], active: null, finished: [] }
    const r = mergeBackup(empty, sample())
    expect(r.tookCurrentGame).toBe(true)
    expect(r.tookActive).toBe(true)
    expect(r.data.sets.length).toBe(1)
    expect(r.data.games.length).toBe(1)
  })

  // Файл web → Android: лежит в test/fixtures и копируется в Android-проект (app/src/test/resources)
  it('файл веб-версии (фикстура) актуален', () => {
    const json = backupToJson(sample(), 'web', 1765200000000)
    if (process.env.UPDATE_FIXTURES) writeFileSync(fixture('backup_web.json'), json)
    expect(readFileSync(fixture('backup_web.json'), 'utf8')).toBe(json)
  })

  // Файл Android → web: создан JVM-тестом Android-версии
  it('читается файл Android-версии', () => {
    const f = fixture('backup_android.json')
    if (!existsSync(f)) return
    const b = parseBackup(readFileSync(f, 'utf8'))
    expect(b.source).toBe('android')
    const { source, exportedAt, ...rest } = b
    expect(rest).toEqual(sample())
  })
})

