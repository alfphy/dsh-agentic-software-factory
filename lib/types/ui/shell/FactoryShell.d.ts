import type { ProjectStore } from '../../factory/project/index.ts';
import type { FactorySlotProps } from '../contracts.ts';
import type { FactoryTranslate } from '../locale.ts';
import type { WorkspaceStores } from '../workspace/workspaceStores.ts';
export interface FactoryShellProps extends FactorySlotProps {
    readonly store: ProjectStore;
    readonly workspaceStores: WorkspaceStores;
    /** Click-only DSH session navigation, supplied by the client entry. */
    readonly openSession: (sessionId: string) => void;
    readonly t: FactoryTranslate;
}
/**
 * The factory page: a top navigation bar (brand, Work Items/Runs navigation,
 * project selector) and the selected view.
 *
 * Work Items stay browser-local. Runs are host-owned: the page reads the
 * host run list/detail through the host client, polls only while a run is
 * active, and never schedules, advances, or stores a run itself. The linked
 * workspace's preserved browser-local v1 runs are only counted for a notice.
 */
export declare function FactoryShell(props: FactoryShellProps): import("react").DetailedReactHTMLElement<{
    className: string;
}, HTMLElement>;
