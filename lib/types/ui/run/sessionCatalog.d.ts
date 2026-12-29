import { type Run, type RunSessionBinding } from '../../factory/run/index.ts';
import type { SessionListSnapshot, SessionSummary, WorkspaceView } from '../contracts.ts';
/**
 * Pure live session catalogue for the New run dialog and the Runs page.
 *
 * Nothing here stores a title or changes a DSH session: every answer is derived
 * from the workspace, session list, archive set, and active runs passed in.
 */
/** Live state shared by the dialog list and the Runs-page lookup. */
export interface SessionCatalogInput {
    readonly workspace: Pick<WorkspaceView, 'sessionIds'> | null;
    readonly archivedSessionIds: readonly string[];
    readonly sessions: SessionListSnapshot;
}
/** Live state the New run dialog's options and selection check read. */
export interface SessionDialogInput extends SessionCatalogInput {
    readonly runs: readonly Run[];
}
/** Why a chosen session can or cannot be used for a new run. */
export type SessionSelectionReason = 'available' | 'other-workspace' | 'archived' | 'missing' | 'blank' | 'child' | 'claimed' | 'running';
/** One entry of the linked workspace's dialog list. */
export interface SessionOption {
    readonly sessionId: string;
    /** The host's human-facing label, read live from the session list. */
    readonly title: string;
    readonly updatedAt: number;
    readonly running: boolean;
    /** Running sessions stay visible with a Running badge but cannot be chosen. */
    readonly selectable: boolean;
}
/** Result of checking one selected session against live state. */
export interface SessionSelection {
    readonly sessionId: string;
    readonly reason: SessionSelectionReason;
    /** True only for `available`, so Start can gate on it directly. */
    readonly selectable: boolean;
    /** The live row when one exists, so a stale selection can still show its title. */
    readonly summary: SessionSummary | null;
    /** The active factory Run claiming the session, when there is one. */
    readonly claimedByRunId: string | null;
}
/** The only part of a Run the Runs-page lookup reads. */
export interface RunSessionCarrier {
    /** Absent on legacy records stored before session binding existed. */
    readonly session?: RunSessionBinding | undefined;
}
/** What the Runs page can show for a Run's session binding. */
export type RunSessionResolution = {
    readonly kind: 'pending-new';
} | {
    readonly kind: 'live';
    readonly sessionId: string;
    readonly title: string;
    readonly running: boolean;
    readonly updatedAt: number;
} | {
    readonly kind: 'unavailable';
    readonly sessionId: string | null;
};
/**
 * Sessions the New run dialog may offer for the linked workspace, newest first.
 *
 * Membership, archive, blank, child, live-row, and active-run claim filters all
 * apply. Running sessions remain listed but carry `selectable: false`.
 */
export declare function dialogSessionOptions(input: SessionDialogInput): readonly SessionOption[];
/**
 * Check a currently selected session against live DSH and factory state.
 *
 * The caller keeps the selected id visible even when this says it can no
 * longer be started. The reason separates busy states (`running`, `claimed`)
 * from unusable ones (`missing`, `archived`, `blank`, `child`,
 * `other-workspace`).
 */
export declare function checkSessionSelection(input: SessionDialogInput, sessionId: string): SessionSelection;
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
export declare function resolveRunSession(input: SessionCatalogInput, run: RunSessionCarrier | null | undefined): RunSessionResolution;
