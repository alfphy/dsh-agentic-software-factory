import { activeRunForSession, type Run, type RunSessionBinding } from '../../factory/run/index.ts'
import type { SessionListSnapshot, SessionSummary, WorkspaceView } from '../contracts.ts'

/**
 * Pure live session catalogue for the New run dialog and the Runs page.
 *
 * Nothing here stores a title or changes a DSH session: every answer is derived
 * from the workspace, session list, archive set, and active runs passed in.
 */

/** Live state shared by the dialog list and the Runs-page lookup. */
export interface SessionCatalogInput {
  readonly workspace: Pick<WorkspaceView, 'sessionIds'> | null
  readonly archivedSessionIds: readonly string[]
  readonly sessions: SessionListSnapshot
}

/** Live state the New run dialog's options and selection check read. */
export interface SessionDialogInput extends SessionCatalogInput {
  readonly runs: readonly Run[]
}

/** Why a chosen session can or cannot be used for a new run. */
export type SessionSelectionReason =
  | 'available'
  | 'other-workspace'
  | 'archived'
  | 'missing'
  | 'blank'
  | 'child'
  | 'claimed'
  | 'running'

/** One entry of the linked workspace's dialog list. */
export interface SessionOption {
  readonly sessionId: string
  /** The host's human-facing label, read live from the session list. */
  readonly title: string
  readonly updatedAt: number
  readonly running: boolean
  /** Running sessions stay visible with a Running badge but cannot be chosen. */
  readonly selectable: boolean
}

/** Result of checking one selected session against live state. */
export interface SessionSelection {
  readonly sessionId: string
  readonly reason: SessionSelectionReason
  /** True only for `available`, so Start can gate on it directly. */
  readonly selectable: boolean
  /** The live row when one exists, so a stale selection can still show its title. */
  readonly summary: SessionSummary | null
  /** The active factory Run claiming the session, when there is one. */
  readonly claimedByRunId: string | null
}

/** The only part of a Run the Runs-page lookup reads. */
export interface RunSessionCarrier {
  /** Absent on legacy records stored before session binding existed. */
  readonly session?: RunSessionBinding | undefined
}

/** What the Runs page can show for a Run's session binding. */
export type RunSessionResolution =
  | { readonly kind: 'pending-new' }
  | {
      readonly kind: 'live'
      readonly sessionId: string
      readonly title: string
      readonly running: boolean
      readonly updatedAt: number
    }
  | { readonly kind: 'unavailable'; readonly sessionId: string | null }

/**
 * The session's live row, or null when the host list has no matching row.
 *
 * `byId` may carry retained subagent fallbacks outside the host list, so the
 * row must also be named by `ids` and must match the requested id.
 */
function liveSummary(sessions: SessionListSnapshot, sessionId: string): SessionSummary | null {
  if (!sessions.ids.includes(sessionId)) return null

  const row = sessions.byId[sessionId]

  if (row === undefined || row.id !== sessionId) return null

  return row
}

function isArchived(input: SessionCatalogInput, sessionId: string): boolean {
  return input.archivedSessionIds.includes(sessionId)
}

function belongsToWorkspace(input: SessionCatalogInput, sessionId: string): boolean {
  return input.workspace !== null && input.workspace.sessionIds.includes(sessionId)
}

function isChild(summary: SessionSummary): boolean {
  return (summary.parentId ?? '') !== ''
}

/**
 * Sessions the New run dialog may offer for the linked workspace, newest first.
 *
 * Membership, archive, blank, child, live-row, and active-run claim filters all
 * apply. Running sessions remain listed but carry `selectable: false`.
 */
export function dialogSessionOptions(input: SessionDialogInput): readonly SessionOption[] {
  if (input.workspace === null) return []

  const options: SessionOption[] = []

  for (const sessionId of input.workspace.sessionIds) {
    const summary = liveSummary(input.sessions, sessionId)

    if (summary === null) continue

    if (isArchived(input, sessionId)) continue

    if (summary.blank) continue

    if (isChild(summary)) continue

    if (activeRunForSession(input.runs, sessionId) !== null) continue

    options.push({
      sessionId,
      title: summary.displayTitle,
      updatedAt: summary.updatedAt,
      running: summary.running,
      selectable: !summary.running,
    })
  }

  // Options are collected in workspace membership order; the stable sort keeps
  // that order for equal timestamps.
  options.sort((left, right) => right.updatedAt - left.updatedAt)

  return options
}

/**
 * Check a currently selected session against live DSH and factory state.
 *
 * The caller keeps the selected id visible even when this says it can no
 * longer be started. The reason separates busy states (`running`, `claimed`)
 * from unusable ones (`missing`, `archived`, `blank`, `child`,
 * `other-workspace`).
 */
export function checkSessionSelection(input: SessionDialogInput, sessionId: string): SessionSelection {
  const summary = liveSummary(input.sessions, sessionId)
  const claimed = activeRunForSession(input.runs, sessionId)
  let reason: SessionSelectionReason

  if (!belongsToWorkspace(input, sessionId)) reason = 'other-workspace'
  else if (isArchived(input, sessionId)) reason = 'archived'
  else if (summary === null) reason = 'missing'
  else if (summary.blank) reason = 'blank'
  else if (isChild(summary)) reason = 'child'
  else if (claimed !== null) reason = 'claimed'
  else if (summary.running) reason = 'running'
  else reason = 'available'

  return {
    sessionId,
    reason,
    selectable: reason === 'available',
    summary,
    claimedByRunId: claimed === null ? null : claimed.id,
  }
}

/**
 * Resolve what the Runs page shows for one run's session binding.
 *
 * Only workspace membership, archival, and a live host row matter here. The
 * dialog's idle, claim, blank, and child filters deliberately do not apply: a
 * Run's own session may be running or claimed by that Run and must still show
 * its title and be openable.
 *
 * A `new` binding without a materialized id (including legacy records with no
 * session at all) is pending creation. Every other binding is live only while
 * DSH still lists its session in the linked workspace.
 */
export function resolveRunSession(
  input: SessionCatalogInput,
  run: RunSessionCarrier | null | undefined,
): RunSessionResolution {
  const binding = run?.session
  const sessionId = binding?.mainSessionId ?? null

  if (sessionId === null) {
    if (binding === undefined || binding.mode === 'new') return { kind: 'pending-new' }

    // An `existing` binding must carry an id; stored-data normalization rejects
    // such a record, so reaching here means corrupt stored data.
    return { kind: 'unavailable', sessionId: null }
  }

  const summary = liveSummary(input.sessions, sessionId)

  if (summary === null || !belongsToWorkspace(input, sessionId) || isArchived(input, sessionId)) {
    return { kind: 'unavailable', sessionId }
  }

  return {
    kind: 'live',
    sessionId,
    title: summary.displayTitle,
    running: summary.running,
    updatedAt: summary.updatedAt,
  }
}
