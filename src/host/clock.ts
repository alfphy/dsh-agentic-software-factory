/** Wall-clock and timer port backed by the host's system timers. */
export interface ClockPort {
  now(): number
  setTimeout(run: () => void, ms: number): () => void
}

export function createClockAdapter(): ClockPort {
  return {
    now: () => Date.now(),
    setTimeout(run, ms) {
      const timer = setTimeout(run, ms)

      return () => {
        clearTimeout(timer)
      }
    },
  }
}
