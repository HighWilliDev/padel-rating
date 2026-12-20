import {
  mdiAccountMultiplePlus, mdiAccountPlus, mdiClose, mdiDelete, mdiFileDocumentOutline, mdiFlag, mdiImage,
  mdiInformationOutline, mdiMenuDown, mdiMinus, mdiPencil, mdiPlus, mdiShareVariant, mdiSkipNext, mdiTrophy,
} from '@mdi/js'
import { useEffect, useState } from 'preact/hooks'
import * as store from '../logic/storage'
import { fmt, formatDate, modeLabel, signed, type Player, type RatingMode, type SavedGame } from '../logic/rating'
import {
  courtsFor, cycleJustCompleted, cycleLength, cyclesCompleted, experienceFor, finish, FORMAT_INFO, FORMATS, isDone,
  plannedRounds, standings, TIEBREAK_ORDER, tournamentRatings, validScore, withScore,
  type TFormat, type TMatch, type TPlayer, type TStanding, type Tournament,
} from '../logic/tournament'
import { schedule } from '../schedule'
import { shareTournamentImage, shareTournamentText } from '../share'
import { Avatar, Card, Dialog, EmptyNote, hideKeyboard, Icon, IconButton, onEnter, SectionTitle } from './components'

export const MIN_POINTS = 8
export const MAX_POINTS = 45
const MEDALS = ['#E8B931', '#B8C0CC', '#CD7F4A']

interface Props {
  mode: RatingMode
  gamePlayers: Player[]
  savedGames: SavedGame[]
  finished: Tournament[]
  setFinished: (l: Tournament[]) => void
  active: Tournament | null
  setActive: (t: Tournament | null) => void
}

type EditTarget = { kind: 'active'; r: number; mi: number } | { kind: 'finished'; id: number; r: number; mi: number }

export function TournamentScreen(p: Props) {
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [edit, setEdit] = useState<EditTarget | null>(null)
  const [shareTarget, setShareTarget] = useState<[Tournament, TStanding[]] | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Tournament | null>(null)
  const t = p.active
  const ratingsOf = (x: Tournament, done: Tournament[]) => tournamentRatings(x, experienceFor(x.players.map(pl => pl.name), p.savedGames, done))

  const editTournament = edit == null ? null : edit.kind === 'active' ? t : p.finished.find(x => x.id === edit.id) ?? null

  return (
    <>
      {t == null
        ? <Setup {...p} />
        : <Active t={t} {...p} ratingsOf={ratingsOf} onFinish={() => { hideKeyboard(); setConfirmFinish(true) }}
          onEdit={(r, mi) => setEdit({ kind: 'active', r, mi })} onShare={(x, table) => setShareTarget([x, table])} />}
      <Finished {...p} ratingsOf={ratingsOf} onShare={(x, table) => setShareTarget([x, table])} onDelete={setDeleteTarget}
        onEdit={(id, r, mi) => setEdit({ kind: 'finished', id, r, mi })} />

      {confirmFinish && t && (() => {
        const unscored = t.rounds[t.current].matches.filter(m => !isDone(m)).length
        return (
          <Dialog title="Завершить турнир?" onDismiss={() => setConfirmFinish(false)} actions={<>
            <button onClick={() => setConfirmFinish(false)}>Отмена</button>
            <button style={{ fontWeight: 700 }} onClick={() => { p.setFinished([finish(t), ...p.finished]); p.setActive(null); setConfirmFinish(false) }}>Завершить</button>
          </>}>
            <span>Турнир перейдёт в «Прошедшие турниры» с текущей таблицей.{unscored > 0 ? ` Матчи текущего раунда без счёта (${unscored}) не войдут в результаты.` : ''}</span>
          </Dialog>
        )
      })()}
      {edit && editTournament && edit.r < editTournament.rounds.length && edit.mi < editTournament.rounds[edit.r].matches.length && (
        <EditScoreDialog
          t={editTournament} r={edit.r} mi={edit.mi}
          note={edit.kind === 'active' ? 'Рейтинги и таблица пересчитаются. Пары уже составленных раундов не меняются.' : 'Таблица и рейтинги этого турнира пересчитаются.'}
          onDismiss={() => setEdit(null)}
          onSave={nt => {
            if (edit.kind === 'active') p.setActive(nt)
            else p.setFinished(p.finished.map(x => (x.id === nt.id ? nt : x)))
            setEdit(null)
          }} />
      )}
      {shareTarget && (
        <Dialog title="Поделиться турниром" onDismiss={() => setShareTarget(null)} actions={<button onClick={() => setShareTarget(null)}>Отмена</button>}>
          <span>{FORMAT_INFO[shareTarget[0].format].title}, {formatDate(shareTarget[0].id)}. Как отправить?</span>
          <button class="btn text" onClick={() => { shareTournamentImage(...shareTarget); setShareTarget(null) }}><Icon path={mdiImage} />Инфографика (картинка PNG)</button>
          <button class="btn text" onClick={() => { shareTournamentText(...shareTarget); setShareTarget(null) }}><Icon path={mdiFileDocumentOutline} />Текст с результатами (.txt)</button>
        </Dialog>
      )}
      {deleteTarget && (
        <Dialog title="Удалить турнир?" onDismiss={() => setDeleteTarget(null)} actions={<>
          <button onClick={() => setDeleteTarget(null)}>Отмена</button>
          <button style={{ color: 'var(--error)', fontWeight: 700 }} onClick={() => { p.setFinished(p.finished.filter(x => x.id !== deleteTarget.id)); setDeleteTarget(null) }}>Удалить</button>
        </>}>
          <span>Турнир от {formatDate(deleteTarget.id)} будет удалён без возможности восстановления.</span>
        </Dialog>
      )}
    </>
  )
}

// ---------- Настройка ----------

const courtsWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'корт' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'корта' : 'кортов')

function Setup(p: Props) {
  // Черновик нового турнира хранится в памяти телефона (как в Android): не пропадает при переключении
  // вкладок, перезагрузке страницы и выгрузке приложения из памяти
  const [draft] = useState(store.loadTournamentDraft)
  const [format, setFormat] = useState<TFormat>(draft?.format ?? 'FLEX')
  const [points, setPoints] = useState(draft?.points ?? 21)
  const [courts, setCourts] = useState(draft?.courts ?? 2)
  const [participants, setParticipants] = useState<TPlayer[]>(draft?.participants ?? [])
  const [newName, setNewName] = useState(draft?.newName ?? '')
  const [newRating, setNewRating] = useState(draft?.newRating ?? '')
  useEffect(() => store.saveTournamentDraft({ format, points, courts, participants, newName, newRating }),
    [format, points, courts, participants, newName, newRating])
  const [message, setMessage] = useState('')
  const [showInfo, setShowInfo] = useState(false)
  const [busy, setBusy] = useState(false)
  const n = participants.length
  const inPlay = courtsFor(n, courts)

  function addPlayer() {
    const name = newName.trim()
    const r = newRating.trim() ? Number(newRating.replace(',', '.')) : 4
    if (!name) setMessage('Введите имя')
    else if (isNaN(r) || r < 1 || r > 7) setMessage('Рейтинг — от 1.00 до 7.00')
    else if (participants.some(x => x.name.toLowerCase() === name.toLowerCase())) setMessage('Такой участник уже есть')
    else { setParticipants([...participants, { name, rating: r }]); setNewName(''); setNewRating(''); setMessage(''); hideKeyboard() }
  }

  const problem = n < 4 ? 'Добавьте минимум 4 участника'
    : points < MIN_POINTS || points > MAX_POINTS ? `Очков в матче: от ${MIN_POINTS} до ${MAX_POINTS}`
      : format === 'TEAM' && n % 2 === 1 ? 'Для командного формата нужно чётное число участников' : null

  return (
    <>
      <Card gap={10}>
        <SectionTitle title="Новый турнир" />
        <div class="row">
          <span class="grow label">Формат</span>
          <IconButton small size={22} path={mdiInformationOutline} label="О формате" onClick={() => setShowInfo(!showInfo)}
            color={showInfo ? 'var(--secondary)' : 'var(--on-surface-variant)'} />
        </div>
        <label class="picker" style={{ padding: '4px 4px 4px 12px' }}>
          <span class="grow semi">{FORMAT_INFO[format].title}</span>
          <Icon path={mdiMenuDown} />
          <select value={format} onChange={e => { setFormat(e.currentTarget.value as TFormat); e.currentTarget.blur() }} onFocus={hideKeyboard}>
            {FORMATS.map(f => <option value={f}>{FORMAT_INFO[f].title}</option>)}
          </select>
        </label>
        {showInfo && <div class="hint">{FORMAT_INFO[format].about}</div>}
        <div class="divider" />
        <div class="row">
          <div class="grow col">
            <span class="label">Очков в матче</span>
            <span class="small muted">сумма счёта обеих пар, {MIN_POINTS}–{MAX_POINTS}</span>
          </div>
          <IconButton path={mdiMinus} label="Меньше очков" onClick={() => setPoints(Math.max(MIN_POINTS, points - 1))} />
          <span class="num" style={{ fontSize: 22, minWidth: 30, textAlign: 'center' }}>{points}</span>
          <IconButton path={mdiPlus} label="Больше очков" onClick={() => setPoints(Math.min(MAX_POINTS, points + 1))} />
        </div>
        <input type="range" min={MIN_POINTS} max={MAX_POINTS} step={1} value={points} onInput={e => setPoints(Number(e.currentTarget.value))} aria-label="Очков в матче" />
        <div class="divider" />
        <div class="row">
          <div class="grow col">
            <span class="label">Кортов доступно</span>
            <span class="small muted">{n < 4 ? 'Нужно минимум 4 участника' : `В игре: ${inPlay} ${courtsWord(inPlay)}, отдыхают за раунд: ${n - inPlay * 4}`}</span>
          </div>
          <IconButton path={mdiMinus} label="Меньше кортов" onClick={() => setCourts(Math.max(1, courts - 1))} />
          <span class="num" style={{ fontSize: 22, minWidth: 30, textAlign: 'center' }}>{courts}</span>
          <IconButton path={mdiPlus} label="Больше кортов" onClick={() => setCourts(Math.min(10, courts + 1))} />
        </div>
      </Card>

      <Card gap={8}>
        <SectionTitle title="Участники" trailing={`${n}`} />
        {participants.map((x, i) => (
          <div class="row gap10">
            <Avatar index={i} name={x.name} size={28} />
            <span class="grow ellipsis">{x.name}</span>
            <span class="num" style={{ fontSize: 16 }}>{fmt(x.rating)}</span>
            <IconButton small path={mdiClose} size={22} label={`Убрать ${x.name}`} color="var(--on-surface-variant)"
              onClick={() => setParticipants(participants.filter((_, k) => k !== i))} />
          </div>
        ))}
        <div class="row gap8">
          <input class="field grow" type="text" autoCapitalize="words" enterKeyHint="next" placeholder="Имя" aria-label="Имя участника"
            value={newName} onInput={e => setNewName(e.currentTarget.value)}
            onKeyDown={onEnter(() => (e => e?.focus())(document.getElementById('new-rating') as HTMLInputElement | null))} />
          <input id="new-rating" class="field center" style={{ width: 96, flex: 'none' }} inputMode="decimal" enterKeyHint="done" placeholder="Рейтинг" aria-label="Рейтинг участника"
            value={newRating} onInput={e => setNewRating((e.currentTarget.value.match(/[\d.,]/g) ?? []).join('').slice(0, 4))}
            onKeyDown={onEnter(addPlayer)} />
          <button class="icon-btn" style={{ background: 'var(--primary)', color: 'var(--on-primary)', flex: 'none' }} aria-label="Добавить участника" onClick={addPlayer}>
            <Icon path={mdiAccountPlus} />
          </button>
        </div>
        {/* Только пока список пуст — потом кнопка мешает (случайные нажатия) */}
        {n === 0 && <button class="btn text" onClick={() => {
          hideKeyboard()
          const existing = new Set(participants.map(x => x.name.toLowerCase()))
          setParticipants([...participants, ...p.gamePlayers.filter(g => g.name.trim() && !existing.has(g.name.toLowerCase())).map(g => ({ name: g.name, rating: g.initial }))])
        }}><Icon path={mdiAccountMultiplePlus} />Добавить игроков из «Игры на 4»</button>}
        {message && <span class="small" style={{ color: 'var(--error)' }}>{message}</span>}
      </Card>

      <div class="col gap6">
        <button class="btn ball wide" style={{ minHeight: 52 }} disabled={problem != null || busy} onClick={async () => {
          hideKeyboard()
          if (problem != null || busy) return
          setBusy(true)
          const t = await schedule({ kind: 'new', format, points, courts, mode: p.mode, players: participants })
          setBusy(false)
          p.setActive(t)
        }}>
          {busy ? <span class="spinner" /> : <Icon path={mdiTrophy} />}
          {busy ? 'Составляю расписание…' : 'Начать турнир'}
        </button>
        {problem && <span class="small muted">{problem}</span>}
      </div>
    </>
  )
}

// ---------- Идущий турнир ----------

function Active({ t, ...p }: Props & {
  t: Tournament
  ratingsOf: (x: Tournament, done: Tournament[]) => number[]
  onFinish: () => void
  onEdit: (r: number, mi: number) => void
  onShare: (t: Tournament, table: TStanding[]) => void
}) {
  const [showRules, setShowRules] = useState(false)
  const [busy, setBusy] = useState(false)
  const round = t.rounds[t.current]
  const planned = plannedRounds(t)
  const ratings = p.ratingsOf(t, p.finished)
  const table = standings(t, ratings)
  const allValid = round.matches.every(m => validScore(m.scoreA, m.scoreB, t.points))

  async function next() {
    hideKeyboard()
    if (!allValid || busy) return
    setBusy(true)
    const nt = await schedule({ kind: 'next', t, ratings, ranking: table.map(s => s.player) })
    setBusy(false)
    p.setActive(nt)
  }
  const NextButton = ({ label, compact }: { label: string; compact?: boolean }) => (
    <button class={'btn ball' + (compact ? ' compact grow' : ' wide')} style={compact ? { flexBasis: 0 } : { minHeight: 52 }} disabled={!allValid || busy} onClick={next}>
      {busy ? <span class="spinner" /> : compact ? null : <Icon path={mdiSkipNext} />}
      <span style={{ whiteSpace: 'nowrap' }}>{busy ? (compact ? 'Подбираю…' : 'Подбираю пары…') : label}</span>
    </button>
  )
  const cycleDone = allValid && cycleJustCompleted(t)
  const cycles = cycleDone ? cyclesCompleted(t, t.current) : 0
  const what = t.format === 'TEAM' ? 'каждая команда сыграла с каждой'
    : t.format === 'MEXICANO' ? 'сыграно столько раундов, сколько нужно для полного круга Американо' : 'каждый сыграл в паре с каждым'

  return (
    <>
      <Card gap={6}>
        <SectionTitle title={FORMAT_INFO[t.format].title} action={
          <IconButton small size={22} path={mdiInformationOutline} label="Порядок определения победителя" onClick={() => setShowRules(!showRules)}
            color={showRules ? 'var(--secondary)' : 'var(--on-surface-variant)'} />
        } />
        <span class="small muted">
          До {t.points} очков · кортов: {t.courts} · участников: {t.players.length} · {planned != null ? `раунд ${t.current + 1} из ${planned}` : `раунд ${t.current + 1}, полный круг ≈ ${cycleLength(t)}`}
        </span>
        <span class="small muted">Рейтинг: {modeLabel(t.mode)}</span>
        {showRules && (
          <div class="hint col gap4">
            <span class="bold">Порядок определения победителя (приоритет сверху вниз):</span>
            {TIEBREAK_ORDER.map((s, i) => <span>{i + 1}. {s}</span>)}
            <span style={{ marginTop: 4 }}>{FORMAT_INFO[t.format].about}</span>
          </div>
        )}
      </Card>

      <Card gap={8}>
        <SectionTitle title={`Раунд ${t.current + 1}`} />
        {round.matches.map((m, mi) => <MatchEditor key={`${t.current}-${mi}`} t={t} m={m} onScore={(a, b) => p.setActive(withScore(t, t.current, mi, a, b))} />)}
        {round.resting.length > 0 && <span class="small muted">Отдыхают: {round.resting.map(i => t.players[i].name).join(', ')}</span>}
        {cycleDone ? (
          <div class="cycle">
            <span class="bold">{cycles > 1 ? `Круг ${cycles} завершён` : 'Полный круг сыгран'}</span>
            <span class="small">Классический принцип формата выполнен: {what}. Можно завершить турнир или продолжить следующий круг.</span>
            <div class="row gap8">
              <button class="btn primary compact grow" style={{ flexBasis: 0 }} onClick={p.onFinish}>Завершить</button>
              <NextButton label="Продолжить" compact />
            </div>
          </div>
        ) : <NextButton label="Следующий раунд" />}
        {!allValid && <span class="small muted">Введите счёт всех матчей: сумма очков — {t.points}.</span>}
      </Card>

      <StandingsCard t={t} table={table} />

      {t.current > 0 && <>
        <SectionTitle title="Сыгранные раунды" trailing={`${t.current}`} style={{ marginTop: 8 }} />
        {Array.from({ length: t.current }, (_, k) => t.current - 1 - k).map(r => (
          <Card gap={4}>
            <PlayedRound t={t} r={r} onEdit={mi => p.onEdit(r, mi)} />
          </Card>
        ))}
      </>}

      <div class="row gap10">
        <button class="btn outline grow" style={{ flexBasis: 0 }} onClick={() => p.onShare(t, table)}><Icon path={mdiShareVariant} size={18} />Поделиться</button>
        <button class="btn primary grow" style={{ flexBasis: 0 }} onClick={p.onFinish}><Icon path={mdiFlag} size={18} />Завершить</button>
      </div>
    </>
  )
}

/** Матч текущего раунда: пары и счёт. Ввод очков одной пары сам дописывает очки другой (сумма = очков в матче). */
function MatchEditor({ t, m, onScore }: { t: Tournament; m: TMatch; onScore: (a: number | null, b: number | null) => void }) {
  const aWins = isDone(m) && m.scoreA! > m.scoreB!, bWins = isDone(m) && m.scoreB! > m.scoreA!
  const toInt = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)
  function set(aText: string | null, bText: string | null) {
    let a = aText != null ? toInt(aText) : m.scoreA
    let b = bText != null ? toInt(bText) : m.scoreB
    if (aText != null) { b = a != null && a <= t.points ? t.points - a : m.scoreB; if (aText === '') a = null }
    if (bText != null) { a = b != null && b <= t.points ? t.points - b : m.scoreA; if (bText === '') b = null }
    onScore(a, b)
  }
  return (
    <div class="match" style={{ background: 'var(--surface-container)' }}>
      <span class="tiny bold" style={{ color: 'var(--secondary)' }}>КОРТ {m.court + 1}</span>
      <TeamScoreRow t={t} team={[m.a1, m.a2]} accent="var(--team-a-accent)" winner={aWins} score={m.scoreA} onChange={v => set(v, null)} />
      <TeamScoreRow t={t} team={[m.b1, m.b2]} accent="var(--team-b-accent)" winner={bWins} score={m.scoreB} onChange={v => set(null, v)} />
    </div>
  )
}

function TeamScoreRow({ t, team, accent, winner, score, onChange }: {
  t: Tournament; team: number[]; accent: string; winner: boolean; score: number | null; onChange: (v: string) => void
}) {
  return (
    <div class="row gap8">
      <span class="dot" style={{ background: accent }} />
      <span class="grow small" style={{ fontWeight: winner ? 700 : 500, color: winner ? 'var(--on-surface)' : 'var(--on-surface-variant)', fontSize: 14 }}>
        {team.map(i => t.players[i].name).join(' + ')}
      </span>
      <ScoreBox value={score?.toString() ?? ''} accent={accent} onChange={onChange} />
    </div>
  )
}

function ScoreBox({ value, accent, onChange, placeholder = '–', small, onFocus, onBlur }: {
  value: string; accent: string; onChange: (v: string) => void; placeholder?: string; small?: boolean; onFocus?: () => void; onBlur?: () => void
}) {
  return (
    <input class={'score-box' + (small ? ' small' : '')} style={{ borderColor: accent }} inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
      value={value} placeholder={placeholder}
      onInput={e => {
        const v = (e.currentTarget.value.match(/\d/g) ?? []).join('').slice(0, 2)
        e.currentTarget.value = v
        onChange(v)
      }}
      onFocus={onFocus} onBlur={onBlur}
      onKeyDown={onEnter(hideKeyboard)} />
  )
}

/** Сыгранный раунд: «Раунд N · Корт K» и матчи компактными строками; нажатие на матч — исправить счёт. */
function PlayedRound({ t, r, onEdit, label = 'Отдыхали' }: { t: Tournament; r: number; onEdit: (mi: number) => void; label?: string }) {
  const ms = t.rounds[r].matches
  const resting = t.rounds[r].resting
  return (
    <>
      <span class="small bold" style={{ color: 'var(--secondary)' }}>Раунд {r + 1}{ms.length === 1 ? ` · Корт ${ms[0].court + 1}` : ''}</span>
      {ms.map((m, mi) => <PlayedMatchRow t={t} m={m} showCourt={ms.length > 1} onEdit={() => onEdit(mi)} />)}
      {resting.length > 0 && <span class="small muted">{label}: {resting.map(i => t.players[i].name).join(', ')}</span>}
    </>
  )
}

function PlayedMatchRow({ t, m, showCourt, onEdit }: { t: Tournament; m: TMatch; showCourt: boolean; onEdit: () => void }) {
  const aWins = isDone(m) && m.scoreA! > m.scoreB!, bWins = isDone(m) && m.scoreB! > m.scoreA!
  return (
    <button class="played" style={{ border: '1px solid var(--outline-variant)', textAlign: 'left' }} onClick={onEdit} aria-label="Исправить счёт">
      {showCourt && <span class="tiny bold" style={{ color: 'var(--secondary)', width: 24 }}>К{m.court + 1}</span>}
      <div class="grow col">
        {([[m.a1, m.a2, 'var(--team-a-accent)', aWins], [m.b1, m.b2, 'var(--team-b-accent)', bWins]] as [number, number, string, boolean][]).map(([x, y, accent, win]) => (
          <div class="row gap6">
            <span class="dot" style={{ width: 6, height: 6, background: accent }} />
            <span class="small" style={{ fontWeight: win ? 700 : 400, color: win ? 'var(--on-surface)' : 'var(--on-surface-variant)' }}>{t.players[x].name} + {t.players[y].name}</span>
          </div>
        ))}
      </div>
      <span class="num" style={{ fontSize: 13, padding: '0 6px' }}>{isDone(m) ? `${m.scoreA}:${m.scoreB}` : '—'}</span>
      <Icon path={mdiPencil} size={16} style={{ color: 'var(--on-surface-variant)', marginRight: 8 }} />
    </button>
  )
}

/** Исправление счёта сыгранного матча. Нажатие на поле — ввод с нуля; не ввели — остаётся старое значение. */
function EditScoreDialog({ t, r, mi, note, onDismiss, onSave }: {
  t: Tournament; r: number; mi: number; note: string; onDismiss: () => void; onSave: (t: Tournament) => void
}) {
  const m = t.rounds[r].matches[mi]
  const [a, setA] = useState(m.scoreA?.toString() ?? '')
  const [b, setB] = useState(m.scoreB?.toString() ?? '')
  const [prevA, setPrevA] = useState(a)
  const [prevB, setPrevB] = useState(b)
  const toInt = (s: string) => (/^\d+$/.test(s) ? Number(s) : null)
  const ai = toInt(a || prevA), bi = toInt(b || prevB) // пустое поле = старое значение
  const valid = validScore(ai, bi, t.points)
  const rows: [number[], string, boolean][] = [[[m.a1, m.a2], 'var(--team-a-accent)', true], [[m.b1, m.b2], 'var(--team-b-accent)', false]]
  return (
    <Dialog title={`Раунд ${r + 1}, корт ${m.court + 1}`} onDismiss={onDismiss} actions={<>
      <button onClick={onDismiss}>Отмена</button>
      <button style={{ fontWeight: 700 }} disabled={!valid} onClick={() => onSave(withScore(t, r, mi, ai, bi))}>Сохранить</button>
    </>}>
      {rows.map(([team, accent, isA]) => (
        <div class="row gap8">
          <span class="dot" style={{ background: accent }} />
          <span class="grow small">{team.map(i => t.players[i].name).join(' + ')}</span>
          <ScoreBox small accent={accent} value={isA ? a : b} placeholder={(isA ? prevA : prevB) || '–'}
            onFocus={() => { if (isA) { setPrevA(a || prevA); setA('') } else { setPrevB(b || prevB); setB('') } }}
            onBlur={() => { if (isA) { if (!a) setA(prevA) } else if (!b) setB(prevB) }}
            onChange={v => {
              const n = toInt(v)
              if (isA) { setA(v); if (n != null && n <= t.points) setB(`${t.points - n}`) }
              else { setB(v); if (n != null && n <= t.points) setA(`${t.points - n}`) }
            }} />
        </div>
      ))}
      <span class="small" style={{ color: valid ? 'var(--on-surface-variant)' : 'var(--error)' }}>{valid ? note : `Сумма очков должна быть ${t.points}.`}</span>
    </Dialog>
  )
}

/** Таблица турнира: место, игрок, победы, разница, очки, рейтинг. */
function StandingsCard({ t, table }: { t: Tournament; table: TStanding[] }) {
  const head = { fontSize: 11.5, color: 'var(--on-surface-variant)' }
  return (
    <Card gap={6}>
      <SectionTitle title="Таблица" />
      <div class="row" style={head}>
        <span style={{ width: 22 }}>#</span>
        <span class="grow">Игрок</span>
        {['В', 'Δ', 'О'].map(s => <span style={{ width: 34, textAlign: 'right' }}>{s}</span>)}
        <span style={{ width: 78, textAlign: 'right' }}>Рейтинг</span>
      </div>
      {table.map((s, i) => {
        const medal = i < 3 && s.played > 0 ? MEDALS[i] : null
        const d = s.ratingNow - s.ratingStart
        return (
          <div class="standing" style={{ background: i < 3 && s.played > 0 ? 'var(--surface-container)' : 'transparent' }}>
            <span style={{ width: 22 }}>{medal ? <span class="medal" style={{ background: medal }}>{i + 1}</span> : <span class="small muted">{i + 1}</span>}</span>
            <Avatar index={s.player} name={t.players[s.player].name} size={22} />
            <span class="grow ellipsis" style={{ marginLeft: 6, fontWeight: i === 0 && s.played > 0 ? 700 : 400 }}>{t.players[s.player].name}</span>
            <span class="num" style={{ width: 34, textAlign: 'right', fontSize: 15 }}>{s.wins}</span>
            <span class="num" style={{ width: 34, textAlign: 'right', fontSize: 15, color: s.diff > 0 ? 'var(--up)' : s.diff < 0 ? 'var(--down)' : 'var(--on-surface-variant)' }}>{(s.diff > 0 ? '+' : '') + s.diff}</span>
            <span class="num muted" style={{ width: 34, textAlign: 'right', fontSize: 15 }}>{s.pointsFor}</span>
            <span class="col" style={{ width: 78, alignItems: 'flex-end' }}>
              <span class="num" style={{ fontSize: 15 }}>{fmt(s.ratingNow)}</span>
              {Math.abs(d) >= 0.005 && <span class="tiny bold" style={{ color: d > 0 ? 'var(--up)' : 'var(--down)' }}>{(d > 0 ? '▲ ' : '▼ ') + signed(d)}</span>}
            </span>
          </div>
        )
      })}
    </Card>
  )
}

// ---------- Прошедшие турниры ----------

function Finished(p: Props & {
  ratingsOf: (x: Tournament, done: Tournament[]) => number[]
  onShare: (t: Tournament, table: TStanding[]) => void
  onDelete: (t: Tournament) => void
  onEdit: (id: number, r: number, mi: number) => void
}) {
  const [expanded, setExpanded] = useState<number | null>(null)
  return (
    <>
      <SectionTitle title="Прошедшие турниры" trailing={`${p.finished.length}`} style={{ marginTop: 8 }} />
      {p.finished.length === 0 && <EmptyNote icon={mdiTrophy} text="Пока нет завершённых турниров." />}
      {p.finished.map((t, idx) => {
        // Опыт для рейтинга — только по более ранним турнирам
        const table = standings(t, p.ratingsOf(t, p.finished.slice(idx + 1)))
        const open = expanded === t.id
        return (
          <div class="col gap8" key={t.id}>
            <Card gap={6}>
              <div class="row gap12">
                <span class="row" style={{ width: 44, height: 44, borderRadius: 14, background: 'var(--primary-container)', color: 'var(--on-primary-container)', justifyContent: 'center', flex: 'none' }}>
                  <Icon path={mdiTrophy} />
                </span>
                <button class="grow col" style={{ textAlign: 'left' }} onClick={() => setExpanded(open ? null : t.id)}>
                  <span class="semi" style={{ fontSize: 16 }}>{formatDate(t.id)}</span>
                  <span class="tiny muted">{FORMAT_INFO[t.format].title} • {t.players.length} уч. • {t.rounds.length} раунд.</span>
                </button>
                <IconButton path={mdiShareVariant} label="Поделиться турниром" onClick={() => p.onShare(t, table)} color="var(--primary)" />
                <IconButton path={mdiDelete} label="Удалить турнир" onClick={() => p.onDelete(t)} color="var(--on-surface-variant)" />
              </div>
              {table.slice(0, 3).map((s, i) => (
                <span class="small" style={{ fontWeight: i === 0 ? 700 : 400 }}>{i + 1}. {t.players[s.player].name} — побед {s.wins}, Δ {(s.diff > 0 ? '+' : '') + s.diff}</span>
              ))}
              <button class="btn text" onClick={() => setExpanded(open ? null : t.id)}>{open ? 'Скрыть подробности' : 'Таблица и раунды'}</button>
            </Card>
            {open && <>
              <StandingsCard t={t} table={table} />
              <Card gap={4}>
                <span class="small muted semi">Раунды — нажмите на матч, чтобы исправить счёт</span>
                {t.rounds.map((_, r) => <PlayedRound t={t} r={r} onEdit={mi => p.onEdit(t.id, r, mi)} />)}
              </Card>
            </>}
          </div>
        )
      })}
    </>
  )
}

