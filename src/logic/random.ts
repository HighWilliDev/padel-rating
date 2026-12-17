// Детерминированный генератор (аналог kotlin.random.Random(seed)): одинаковый seed — одинаковое расписание.
export class Rng {
  private s: number
  constructor(seed: number) {
    // Перемешиваем seed (может быть большим числом) в 32 бита
    let h = 0x9e3779b9 ^ Math.floor(seed % 4294967296)
    h = Math.imul(h ^ Math.floor(seed / 4294967296), 0x85ebca6b)
    h ^= h >>> 13
    this.s = h >>> 0
  }
  /** mulberry32: [0, 1) */
  nextDouble(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  nextInt(from: number, until: number): number {
    return from + Math.floor(this.nextDouble() * (until - from))
  }
  shuffled<T>(list: readonly T[]): T[] {
    const a = list.slice()
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.nextDouble() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
}
