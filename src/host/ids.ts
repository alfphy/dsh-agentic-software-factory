/**
 * Host run, attempt, root-session, and engine-owner identifiers.
 *
 * Run ids carry the `run-` prefix so they can never collide with legacy
 * browser-local ids (`run-work-item-<n>-<m>`). The root session id is a plain
 * DSH session UUID; the owner id is stable for one adapter (one engine).
 */
import { randomUUID } from 'node:crypto'

export interface IdsPort {
  nextRunId(): string
  nextAttemptId(): string
  nextRootSessionId(): string
  owner(): string
}

export function createIdsAdapter(): IdsPort {
  const ownerId = `owner-${randomUUID()}`

  return {
    nextRunId: () => `run-${randomUUID()}`,
    nextAttemptId: () => `attempt-${randomUUID()}`,
    nextRootSessionId: () => randomUUID(),
    owner: () => ownerId,
  }
}
