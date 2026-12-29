import type { ComponentType, ReactNode, RefObject } from 'react';
/**
 * Structural subset of the host contracts this plugin consumes.
 *
 * The names on the left are DSH's: `WorkspaceView`/`WorkspaceSnapshot` come
 * from the workspace controller, and `renderFactorySlot` is the renderer's
 * Factory capability. Keeping the subset local lets the client bundle consume
 * those host values without importing another plugin's modules at build time.
 */
export interface WorkspaceView {
    readonly workspaceId: string;
    readonly title: string;
    readonly path: string;
    /** Sessions accounted to this workspace, in its manual order. */
    readonly sessionIds: readonly string[];
}
export interface WorkspaceSnapshot {
    readonly items: readonly WorkspaceView[];
    /** Registry-global archived session set. */
    readonly archivedSessionIds: readonly string[];
    readonly phase: 'pending' | 'ready';
}
export type WorkspacesHook = <S>(selector: (state: WorkspaceSnapshot) => S) => S;
/**
 * One row of DSH's live session list, reduced to what the factory reads.
 *
 * `displayTitle` is the host's human-facing label (durable title, project
 * basename, then session id); `title` is only the durable title, when present.
 */
export interface SessionSummary {
    readonly id: string;
    readonly displayTitle: string;
    readonly title?: string;
    readonly running: boolean;
    readonly blank: boolean;
    readonly updatedAt: number;
    /** Set when this row is a child/subagent session. */
    readonly parentId?: string;
}
/**
 * The host session list snapshot exposed by `useSessions`.
 *
 * `ids` is the authoritative host list membership; `byId` also carries
 * retained subagent fallbacks that are not part of that list.
 */
export interface SessionListSnapshot {
    readonly ids: readonly string[];
    readonly byId: Readonly<Record<string, SessionSummary>>;
}
export type SessionsHook = <S>(selector: (state: SessionListSnapshot) => S) => S;
/** Caller input of the host-owned `workspace.picker` Factory. */
export interface WorkspacePickerProps {
    open: boolean;
    anchorRef?: RefObject<HTMLElement | null> | undefined;
    selectedId?: string | undefined;
    onPick: (workspaceId: string) => void;
    onClose: () => void;
}
export type RenderFactorySlot = (name: 'workspace.picker', props: WorkspacePickerProps) => ReactNode;
/** The renderer's document-level portal (keeps the package style scope). */
export interface DocumentPortalProps {
    readonly children?: ReactNode;
    readonly onKeyDown?: (event: KeyboardEvent) => void;
    readonly onKeyDownCapture?: (event: KeyboardEvent) => void;
}
export type DocumentPortal = ComponentType<DocumentPortalProps>;
export type UseDocumentPortal = () => DocumentPortal;
/** Standard slot props the factory page reads from the renderer. */
export interface FactorySlotProps {
    readonly useWorkspaces: WorkspacesHook;
    readonly useSessions: SessionsHook;
    readonly renderFactorySlot: RenderFactorySlot;
    /** Portal to the mount document so modals escape the factory pane. */
    readonly useDocumentPortal?: UseDocumentPortal | undefined;
}
