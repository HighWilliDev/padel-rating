import {
  mdiAlertCircleOutline, mdiCalendar, mdiCheckCircle, mdiContentSave, mdiDelete, mdiFileDocumentOutline, mdiImage,
  mdiDownload, mdiInformationOutline, mdiMenuDown, mdiUpload, mdiShareVariant, mdiTennis, mdiTrophy,
} from '@mdi/js'
import { useEffect, useRef, useState } from 'preact/hooks'
import { setTeamsText } from '../logic/game'
import { fmt, formatDate, modeLabel, recalculate, type Player, type RatingMode, type SavedGame, type SetResult } from '../logic/rating'
import { experienceFor, type Tournament } from '../logic/tournament'
import * as store from '../logic/storage'
import { backupSummary, backupToJson, mergeBackup, mergeReport, parseBackup, type AppData, type Backup } from '../logic/backup'
import { shareBackup, shareGameImage, shareGameText } from '../share'
import {
  Avatar, Card, DeltaChip, Dialog, EmptyNote, hideKeyboard, Icon, IconButton, onEnter, RatingBar, ScorePill,
  SectionTitle, Segmented, TeamLine, TeamPanel, VsDivider,
} from './components'
import { TournamentScreen } from './TournamentScreen'

declare const __APP_VERSION__: string

export function App() {
  const [mode, setMode] = useState<RatingMode>(store.loadMode)
  const [players, setPlayers] = useState<Player[]>(store.loadPlayers)
  const [sets, setSets] = useState<SetResult[]>(store.loadSets)
  const [savedGames, setSavedGames] = useState<SavedGame[]>(store.loadGames)
  const [finished, setFinishedState] = useState<Tournament[]>(store.loadFinishedTournaments)
  const [active, setActiveState] = useState<Tournament | null>(store.loadActiveTournament)
  const [tournamentScreen, setTournamentScreen] = useState(store.loadScreenTournament)
  const [shareTarget, setShareTarget] = useState<SavedGame | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SavedGame | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [importing, setImporting] = useState<Backup | null>(null)

  // Сохранение текущей игры при каждом изменении
  useEffect(() => store.save(players, sets, mode), [players, sets, mode])
  const setFinished = (list: Tournament[]) => { setFinishedState(list); store.saveFinishedTournaments(list) }
  const setActive = (t: Tournament | null) => { setActiveState(t); store.saveActiveTournament(t) }

  const recalc = (ps: Player[], ss: SetResult[], m: RatingMode, games = savedGames, done = finished) =>
    recalculate(ps, ss, m, experienceFor(ps.map(p => p.name), games, done))
  // Завершённые турниры и сохранённые игры дают «опыт» для модели Playtomic — пересчитываем при их изменении
  useEffect(() => { setPlayers(ps => recalc(ps, sets, mode)) }, [finished, savedGames]) // eslint-disable-line

  const showToast = (s: string) => { setToast(s); setTimeout(() => setToast(t => (t === s ? null : t)), 3500) }

  function saveCurrentGame() {
    if (sets.length === 0) { setMessage('Нет сетов для сохранения'); return }
    const game: SavedGame = { time: Date.now(), mode, players, sets }
    const games = [game, ...savedGames]
    setSavedGames(games); store.saveGames(games)
    // Текущая игра очищается, игроки (имена и стартовые рейтинги) остаются
    setSets([])
    setPlayers(players.map(p => ({ ...p, rating: p.initial })))
    setMessage('Игра сохранена: ' + formatDate(game.time))
  }

  // ---------- Резервная копия / перенос ----------
  const appData = (): AppData => ({ mode, players, sets, games: savedGames, active, finished })
  function applyData(d: AppData) {
    setMode(d.mode)
    // В файле без игроков «Игры на 4» — оставляем своих, без сетов
    const ok = d.players.length === 4
    const ss = ok ? d.sets : []
    setSets(ss)
    setPlayers(recalc(ok ? d.players : players.map(p => ({ ...p, rating: p.initial })), ss, d.mode, d.games, d.finished))
    setSavedGames(d.games); store.saveGames(d.games)
    setFinished(d.finished)
    setActive(d.active)
  }
  async function openBackupFile(file: File) {
    try { setImporting(parseBackup(await file.text())) } catch (e) { showToast((e as Error).message) }
  }

  return (
    <>
      <TopBar
        gameActions={!tournamentScreen}
        onTitle={() => showToast(`Padel Rating Tracker\nВерсия ${__APP_VERSION__}`)}
        onShare={() => { hideKeyboard(); if (sets.length === 0) setMessage('Нет сетов для отправки'); else setShareTarget({ time: Date.now(), mode, players, sets }) }}
        onSave={() => { hideKeyboard(); saveCurrentGame() }}
      />
      <main>
        <Segmented
          value={tournamentScreen}
          onChange={v => { hideKeyboard(); setTournamentScreen(v); store.saveScreenTournament(v) }}
          options={[
            { value: false, label: <><Icon path={mdiTennis} size={18} />Игра на 4</> },
            { value: true, label: <><Icon path={mdiTrophy} size={18} />Турнир</> },
          ]}
        />
        {tournamentScreen
          ? <TournamentScreen mode={mode} gamePlayers={players} savedGames={savedGames} finished={finished} setFinished={setFinished} active={active} setActive={setActive} />
          : <GameScreen
            players={players} sets={sets} mode={mode} message={message} setMessage={setMessage}
            savedGames={savedGames}
            updatePlayers={next => setPlayers(recalc(next, sets, mode))}
            addSet={s => { const ss = [...sets, s]; setSets(ss); setPlayers(recalc(players, ss, mode)) }}
            removeSet={i => { const ss = sets.filter((_, k) => k !== i); setSets(ss); setPlayers(recalc(players, ss, mode)) }}
            onShareGame={setShareTarget} onDeleteGame={setDeleteTarget}
          />}
        <SectionTitle title="Настройки" style={{ marginTop: 8 }} />
        <Settings mode={mode} onChange={m => { setMode(m); setPlayers(recalc(players, sets, m)) }} />
        <BackupCard onExport={() => shareBackup(backupToJson(appData(), 'web'))} onImport={openBackupFile} />
      </main>

      {shareTarget && (
        <Dialog title="Поделиться игрой" onDismiss={() => setShareTarget(null)} actions={<button onClick={() => setShareTarget(null)}>Отмена</button>}>
          <span>Игра от {formatDate(shareTarget.time)}. Как отправить?</span>
          <button class="btn text" onClick={() => { shareGameImage(shareTarget); setShareTarget(null) }}><Icon path={mdiImage} />Скриншот (картинка PNG)</button>
          <button class="btn text" onClick={() => { shareGameText(shareTarget); setShareTarget(null) }}><Icon path={mdiFileDocumentOutline} />Файл с информацией (.txt)</button>
        </Dialog>
      )}
      {deleteTarget && (
        <Dialog title="Удалить сохранённую игру?" onDismiss={() => setDeleteTarget(null)} actions={<>
          <button onClick={() => setDeleteTarget(null)}>Отмена</button>
          <button style={{ color: 'var(--error)', fontWeight: 700 }} onClick={() => {
            const games = savedGames.filter(g => g !== deleteTarget)
            setSavedGames(games); store.saveGames(games); setDeleteTarget(null)
          }}>Удалить</button>
        </>}>
          <span>Игра от {formatDate(deleteTarget.time)} будет удалена без возможности восстановления.</span>
        </Dialog>
      )}
      {importing && (
        <Dialog title="Загрузить копию" onDismiss={() => setImporting(null)} actions={<button onClick={() => setImporting(null)}>Отмена</button>}>
          <span>В файле{importing.exportedAt ? ` от ${formatDate(importing.exportedAt)}` : ''}{importing.source ? ` (${importing.source === 'android' ? 'Android' : 'iPhone/веб'})` : ''}: {backupSummary(importing)}.</span>
          <span class="muted" style={{ fontSize: 14 }}>«Добавить» — повторы пропускаются, ваши текущие игра и турнир остаются. «Заменить» — ваши данные будут удалены.</span>
          <button class="btn text" onClick={() => {
            const r = mergeBackup(appData(), importing)
            applyData(r.data); setImporting(null); showToast(mergeReport(r))
          }}><Icon path={mdiDownload} />Добавить к моим</button>
          <button class="btn text" style={{ color: 'var(--error)' }} onClick={() => {
            applyData(importing); setImporting(null); showToast('Копия загружена: данные заменены.')
          }}><Icon path={mdiAlertCircleOutline} />Заменить всё</button>
        </Dialog>
      )}
      {toast && <div class="toast">{toast}</div>}
    </>
  )
}

function TopBar({ gameActions, onTitle, onShare, onSave }: { gameActions: boolean; onTitle: () => void; onShare: () => void; onSave: () => void }) {
  return (
    <header class="topbar row">
      <svg class="court" viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden="true">
        <defs><radialGradient id="glow" cx="0.85" cy="0.15" r="0.6"><stop offset="0" stop-color="#85CED1" stop-opacity=".35" /><stop offset="1" stop-color="#85CED1" stop-opacity="0" /></radialGradient></defs>
        <rect width="400" height="80" fill="url(#glow)" />
        <g stroke="#fff" stroke-opacity=".1" stroke-width="1.5" fill="none">
          <rect x="168" y="18" width="252" height="100" />
          <path d="M213 18V118M375 18V118M213 68H375" />
        </g>
        <path d="M294 12V118" stroke="#fff" stroke-opacity=".2" stroke-width="3.5" />
      </svg>
      <button class="col" style={{ textAlign: 'left', position: 'relative' }} onClick={onTitle} aria-label="Версия приложения">
        <span class="title">PADEL RATING</span>
        <span class="subtitle">Ваши игры и турниры</span>
      </button>
      {gameActions && (
        <div class="actions row gap4">
          <IconButton path={mdiShareVariant} label="Поделиться текущей игрой" onClick={onShare} color="#fff" />
          <IconButton path={mdiContentSave} label="Сохранить игру" onClick={onSave} class="fab-save" />
        </div>
      )}
    </header>
  )
}

function Settings({ mode, onChange }: { mode: RatingMode; onChange: (m: RatingMode) => void }) {
  const [info, setInfo] = useState(false)
  return (
    <Card gap={10}>
      <div class="row">
        <span class="grow semi" style={{ fontSize: 16 }}>Модель расчёта</span>
        <IconButton small path={mdiInformationOutline} label="Как считается рейтинг" onClick={() => setInfo(!info)} size={22}
          color={info ? 'var(--secondary)' : 'var(--on-surface-variant)'} />
      </div>
      <Segmented tertiary value={mode} onChange={onChange} options={[{ value: 'LUNDA_MODEL', label: 'Lunda' }, { value: 'PLAYTOMIC', label: 'Playtomic' }]} />
      {info && (
        <div class="hint col gap6">
          <span>{mode === 'LUNDA_MODEL'
            ? 'Модель Lunda (по опубликованным принципам): шкала 1–7, учитывается только итог сета и сила соперников, разница геймов не важна. Шаг одинаков для всех игроков — при равных парах около ±0,035 за сет. Точная формула Lunda не публикуется, это независимая оценка.'
            : 'Модель Playtomic: ожидаемый результат против фактического, разница геймов не важна. Плюс «надёжность»: при равных парах базовый шаг около ±0,035 за сет, но у новичка он до 3 раз больше (до ±0,105), постепенно снижаясь до базового к 20 сыгранным сетам (по имени игрока, с учётом сохранённых игр и турниров). Формула Playtomic закрыта, это реконструкция.'}</span>
          <span>Рейтинг пересчитывается от стартовых значений по всей истории сетов, поэтому смена модели пересчитывает всё. Сила пары — среднее рейтингов двух игроков; победа над более сильной парой даёт больше, поражение от более слабой — отнимает больше. Ничья в неполном сете (например, 4:4) — результат 0,5 для каждой команды. Удаление сета пересчитывает остальные. Сохранение игры (значок дискеты) переносит сеты в «Сохранённые игры» и начинает новую игру с теми же игроками. Данные хранятся локально на устройстве.</span>
        </div>
      )}
    </Card>
  )
}

function BackupCard({ onExport, onImport }: { onExport: () => void; onImport: (f: File) => void }) {
  const [info, setInfo] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  return (
    <Card gap={10}>
      <div class="row">
        <span class="grow semi" style={{ fontSize: 16 }}>Резервная копия и перенос</span>
        <IconButton small path={mdiInformationOutline} label="О резервной копии" onClick={() => setInfo(!info)} size={22}
          color={info ? 'var(--secondary)' : 'var(--on-surface-variant)'} />
      </div>
      <div class="row gap8">
        <button class="btn outline compact grow nowrap" onClick={onExport}><Icon path={mdiUpload} size={18} />Сохранить</button>
        <button class="btn outline compact grow nowrap" onClick={() => input.current?.click()}><Icon path={mdiDownload} size={18} />Загрузить</button>
      </div>
      <input ref={input} type="file" accept=".json,application/json" style={{ display: 'none' }}
        onChange={e => { const el = e.currentTarget; const f = el.files?.[0]; el.value = ''; if (f) onImport(f) }} />
      {info && (
        <div class="hint col gap6">
          <span>«Сохранить» создаёт файл .json со всеми данными: текущая игра, сохранённые игры, идущий и прошедшие турниры, модель расчёта. Его можно сохранить в «Файлы», отправить в мессенджер или по почте.</span>
          <span>Файл одинаковый для Android и iPhone — так данные переносятся между телефонами в обе стороны. «Загрузить» предложит добавить данные к своим (повторы пропускаются) или заменить всё.</span>
        </div>
      )}
    </Card>
  )
}

// ---------- Игра на 4 ----------

interface GameProps {
  players: Player[]; sets: SetResult[]; mode: RatingMode; savedGames: SavedGame[]
  message: string; setMessage: (s: string) => void
  updatePlayers: (p: Player[]) => void; addSet: (s: SetResult) => void; removeSet: (i: number) => void
  onShareGame: (g: SavedGame) => void; onDeleteGame: (g: SavedGame) => void
}

function GameScreen(p: GameProps) {
  const { players, sets } = p
  const [slots, setSlots] = useState([0, 1, 2, 3])
  const [scoreA, setScoreA] = useState('6'), [scoreB, setScoreB] = useState('4')
  // Счёт при фокусе очищается (прежнее значение — подсказкой); пустое поле при уходе возвращает прежнее
  const [prevA, setPrevA] = useState('6'), [prevB, setPrevB] = useState('4')
  const [showHint, setShowHint] = useState(false)
  const scoreBRef = useRef<HTMLInputElement>(null)

  // Выбор игрока в слот: если он уже стоит в другом слоте, туда переходит прежний игрок этого слота
  const assignSlot = (slot: number, player: number) => {
    const s = slots.slice()
    const other = s.indexOf(player)
    if (other >= 0 && other !== slot) s[other] = s[slot]
    s[slot] = player
    setSlots(s)
  }

  function saveSet() {
    hideKeyboard()
    const sa = /^\d+$/.test(scoreA) ? Number(scoreA) : null
    const sb = /^\d+$/.test(scoreB) ? Number(scoreB) : null
    const msg = new Set(slots).size !== 4 ? 'Выберите четырёх разных игроков'
      : sa == null || sb == null ? 'Введите корректный счёт'
        : sa === 0 && sb === 0 ? 'Введите счёт сета (не 0:0)'
          : sa > 7 || sb > 7 ? 'Для обычного сета счёт не может быть больше 7' : ''
    p.setMessage(msg)
    if (!msg && sa != null && sb != null) {
      p.addSet({ a: slots[0], b: slots[1], c: slots[2], d: slots[3], scoreA: sa, scoreB: sb })
      p.setMessage('Сет сохранён. Рейтинги обновлены.')
    }
  }

  const ok = p.message.startsWith('Сет сохранён') || p.message.startsWith('Игра сохранена')
  const msgColor = ok ? 'var(--up)' : 'var(--error)'

  return (
    <>
      <Card gap={8}>
        <SectionTitle title="Игроки и рейтинг" trailing="1–7" />
        {players.map((pl, i) => <PlayerTile key={i} index={i} player={pl} players={players} update={p.updatePlayers} />)}
      </Card>

      <Card gap={10}>
        <SectionTitle title="Новый сет" action={
          <IconButton small path={mdiInformationOutline} size={22} label="Подсказка по вводу сета" onClick={() => setShowHint(!showHint)}
            color={showHint ? 'var(--secondary)' : 'var(--on-surface-variant)'} />
        } />
        {showHint && <div class="hint">Можно вносить и неполный сет, в том числе ничью (например, 4:4). Если выбрать игрока, который уже стоит в другом месте, они поменяются местами.</div>}
        <TeamPanel title="Команда 1" container="var(--team-a)" accent="var(--team-a-accent)">
          <div class="row gap8">
            <PlayerPicker players={players} selected={slots[0]} accent="var(--team-a-accent)" onSelect={i => assignSlot(0, i)} />
            <PlayerPicker players={players} selected={slots[1]} accent="var(--team-a-accent)" onSelect={i => assignSlot(1, i)} />
          </div>
        </TeamPanel>
        <VsDivider />
        <TeamPanel title="Команда 2" container="var(--team-b)" accent="var(--team-b-accent)">
          <div class="row gap8">
            <PlayerPicker players={players} selected={slots[2]} accent="var(--team-b-accent)" onSelect={i => assignSlot(2, i)} />
            <PlayerPicker players={players} selected={slots[3]} accent="var(--team-b-accent)" onSelect={i => assignSlot(3, i)} />
          </div>
        </TeamPanel>
        <div class="row gap12">
          <div class="grow col">
            <span class="field-label">Команда 1</span>
            <input class="score-field" style={{ borderColor: 'var(--team-a-accent)' }} inputMode="numeric" pattern="[0-9]*" enterKeyHint="next"
              value={scoreA} placeholder={prevA}
              onFocus={() => { if (scoreA) { setPrevA(scoreA); setScoreA('') } }}
              onBlur={() => { if (!scoreA) setScoreA(prevA) }}
              onInput={e => setScoreA((e.currentTarget.value.match(/\d/g) ?? []).join('').slice(0, 2))}
              onKeyDown={onEnter(() => scoreBRef.current?.focus())} />
          </div>
          <span class="num muted" style={{ fontSize: 34, marginTop: 14 }}>:</span>
          <div class="grow col">
            <span class="field-label">Команда 2</span>
            <input ref={scoreBRef} class="score-field" style={{ borderColor: 'var(--team-b-accent)' }} inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
              value={scoreB} placeholder={prevB}
              onFocus={() => { if (scoreB) { setPrevB(scoreB); setScoreB('') } }}
              onBlur={() => { if (!scoreB) setScoreB(prevB) }}
              onInput={e => setScoreB((e.currentTarget.value.match(/\d/g) ?? []).join('').slice(0, 2))}
              onKeyDown={onEnter(hideKeyboard)} />
          </div>
        </div>
        <button class="btn ball wide" style={{ minHeight: 52 }} onClick={saveSet}>
          <Icon path={mdiTennis} />Сохранить сет и пересчитать рейтинг
        </button>
        {p.message && (
          <div class="msg" style={{ color: msgColor, background: `color-mix(in srgb, ${msgColor} 12%, transparent)` }}>
            <Icon path={ok ? mdiCheckCircle : mdiAlertCircleOutline} size={18} />{p.message}
          </div>
        )}
      </Card>

      <SectionTitle title="История сетов" trailing={`${sets.length} сетов`} style={{ marginTop: 8 }} />
      {sets.length === 0
        ? <EmptyNote icon={mdiTennis} text="Пока нет сохранённых результатов. Добавьте первый сет выше." />
        : sets.map((s, i) => (
          <div class="card row" style={{ padding: '12px 4px 12px 16px', borderRadius: 20, gap: 8 }}>
            <div class="grow col gap4">
              <span class="tiny bold" style={{ color: 'var(--secondary)' }}>СЕТ {i + 1}</span>
              <TeamLine text={`${players[s.a].name} + ${players[s.b].name}`} accent="var(--team-a-accent)" winner={s.scoreA > s.scoreB} />
              <TeamLine text={`${players[s.c].name} + ${players[s.d].name}`} accent="var(--team-b-accent)" winner={s.scoreB > s.scoreA} />
            </div>
            <ScorePill a={s.scoreA} b={s.scoreB} />
            <IconButton path={mdiDelete} label="Удалить сет" onClick={() => p.removeSet(i)} color="var(--on-surface-variant)" />
          </div>
        ))}

      <SectionTitle title="Сохранённые игры" trailing={`${p.savedGames.length}`} style={{ marginTop: 8 }} />
      {p.savedGames.length === 0
        ? <EmptyNote icon={mdiTennis} text="Пока нет сохранённых игр. Нажмите на значок дискеты вверху, чтобы сохранить текущую игру по дате." />
        : p.savedGames.map(g => <SavedGameCard key={g.time} game={g} onShare={() => p.onShareGame(g)} onDelete={() => p.onDeleteGame(g)} />)}
    </>
  )
}

function PlayerTile({ index, player, players, update }: { index: number; player: Player; players: Player[]; update: (p: Player[]) => void }) {
  const defaultName = `Игрок ${index + 1}`
  // Имя по умолчанию при фокусе показывается пустым — ввод с нуля
  const [nameCleared, setNameCleared] = useState(false)
  const [draft, setDraft] = useState(fmt(player.initial))
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setDraft(fmt(player.initial)) }, [player.initial])
  const set = (patch: Partial<Player>) => update(players.map((p, k) => (k === index ? { ...p, ...patch } : p)))
  return (
    <div class="tile">
      <div class="row gap8">
        <Avatar index={index} name={player.name} size={32} />
        <input class="field grow" type="text" autoCapitalize="words" enterKeyHint="done" aria-label={defaultName}
          value={nameCleared ? '' : player.name} placeholder={defaultName}
          onFocus={() => { if (player.name === defaultName) setNameCleared(true) }}
          onInput={e => { setNameCleared(false); set({ name: e.currentTarget.value }) }}
          onBlur={() => { setNameCleared(false); if (!player.name.trim()) set({ name: defaultName }) }}
          onKeyDown={onEnter(hideKeyboard)} />
        <div class="col" style={{ width: 74 }}>
          <input class="field center" inputMode="decimal" enterKeyHint="done" aria-label="Стартовый рейтинг"
            value={draft} placeholder={fmt(4)}
            onFocus={() => { focused.current = true; if (player.initial === 4 && draft === fmt(4)) setDraft('') }}
            onInput={e => {
              const v = e.currentTarget.value
              setDraft(v)
              const n = Number(v.replace(',', '.'))
              if (v.trim() && !isNaN(n) && n >= 1 && n <= 7) set({ initial: n })
            }}
            onBlur={() => {
              focused.current = false
              const n = Number(draft.replace(',', '.'))
              if (!draft.trim() || isNaN(n) || n < 1 || n > 7) setDraft(fmt(player.initial))
            }}
            onKeyDown={onEnter(hideKeyboard)} />
        </div>
      </div>
      <div class="row gap8">
        <div class="grow" style={{ paddingLeft: 2 }}><RatingBar rating={player.rating} /></div>
        <span class="num" style={{ fontSize: 20 }}>{fmt(player.rating)}</span>
        <DeltaChip diff={player.rating - player.initial} compact />
      </div>
    </div>
  )
}

/** Выбор игрока: аватар, имя (до 2 строк) и стрелка; список — нативный (колесо выбора на iPhone) */
function PlayerPicker({ players, selected, accent, onSelect }: { players: Player[]; selected: number; accent: string; onSelect: (i: number) => void }) {
  const p = players[selected]
  return (
    <label class="picker grow" style={{ flexBasis: 0 }}>
      {p && <Avatar index={selected} name={p.name} size={22} />}
      <span class="name grow">{p?.name ?? ''}</span>
      <Icon path={mdiMenuDown} size={20} style={{ color: accent }} />
      <select value={String(selected)} onChange={e => { onSelect(Number(e.currentTarget.value)); e.currentTarget.blur() }} onFocus={hideKeyboard}>
        {players.map((x, i) => <option value={String(i)}>{`${x.name} • ${fmt(x.rating)}`}</option>)}
      </select>
    </label>
  )
}

function SavedGameCard({ game, onShare, onDelete }: { game: SavedGame; onShare: () => void; onDelete: () => void }) {
  return (
    <Card gap={8}>
      <div class="row gap12">
        <span class="row" style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--primary-container)', color: 'var(--on-primary-container)', justifyContent: 'center' }}>
          <Icon path={mdiCalendar} />
        </span>
        <div class="grow col">
          <span class="semi" style={{ fontSize: 16 }}>{formatDate(game.time)}</span>
          <span class="tiny muted">{modeLabel(game.mode)} • {game.sets.length} сетов</span>
        </div>
        <IconButton path={mdiShareVariant} label="Поделиться игрой" onClick={onShare} color="var(--primary)" />
        <IconButton path={mdiDelete} label="Удалить игру" onClick={onDelete} color="var(--on-surface-variant)" />
      </div>
      <div class="divider" />
      <span class="label small">Рейтинг: старт → итог</span>
      {game.players.map((pl, i) => (
        <div class="row gap8">
          <Avatar index={i} name={pl.name} size={26} />
          <span class="grow ellipsis">{pl.name}</span>
          <span class="small semi">{fmt(pl.initial)} → {fmt(pl.rating)}</span>
          <DeltaChip diff={pl.rating - pl.initial} />
        </div>
      ))}
      {game.sets.length > 0 && <>
        <div class="divider" />
        <span class="label small">Сеты</span>
        {game.sets.map((s, i) => (
          <div class="row gap8">
            <span class="grow small">{i + 1}. {setTeamsText(game, s)}</span>
            <ScorePill a={s.scoreA} b={s.scoreB} small />
          </div>
        ))}
      </>}
    </Card>
  )
}

