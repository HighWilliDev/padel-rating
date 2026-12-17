// Составление расписания турнира в фоне — интерфейс не подвисает (на Android это Dispatchers.Default).
import { newTournament, nextRound, type TFormat, type TPlayer, type Tournament } from './logic/tournament'

export type WorkerRequest =
  | { id: number; kind: 'new'; format: TFormat; points: number; courts: number; mode: string; players: TPlayer[] }
  | { id: number; kind: 'next'; t: Tournament; ratings: number[]; ranking: number[] }

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const q = e.data
  const t = q.kind === 'new' ? newTournament(q.format, q.points, q.courts, q.mode, q.players) : nextRound(q.t, q.ratings, q.ranking)
  ;(self as unknown as Worker).postMessage({ id: q.id, t })
}
