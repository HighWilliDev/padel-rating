import type { WorkerRequest } from './worker'
import type { Tournament } from './logic/tournament'

type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, (t: Tournament) => void>()

/** Выполнить составление расписания в фоновом потоке */
export function schedule(req: Req): Promise<Tournament> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; t: Tournament }>) => {
      pending.get(e.data.id)?.(e.data.t)
      pending.delete(e.data.id)
    }
  }
  const id = ++seq
  return new Promise(resolve => {
    pending.set(id, resolve)
    worker!.postMessage({ ...req, id })
  })
}
