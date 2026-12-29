/**
 * Browser-local storage access for the factory's browser repositories.
 *
 * Returns null when no browser storage is reachable, so callers can keep
 * working in memory.
 */
export declare function browserLocalStorage(): Storage | null;
