/**
 * Browser-local storage access for the factory's browser repositories.
 *
 * Returns null when no browser storage is reachable, so callers can keep
 * working in memory.
 */
export function browserLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null

    return window.localStorage ?? null
  } catch {
    return null
  }
}
