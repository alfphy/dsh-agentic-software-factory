import type { FactoryTranslate } from '../locale.ts';
import { type HostRunClient } from '../run/hostRunClient.ts';
export type GitHubPanelClient = Pick<HostRunClient, 'githubAuthStatus' | 'startGitHubDeviceFlow' | 'githubDeviceFlowStatus' | 'cancelGitHubDeviceFlow' | 'signInGitHubPat' | 'disconnectGitHub' | 'listGitHubRepositories' | 'createGitHubRepository' | 'githubConnection' | 'connectGitHub' | 'unlinkGitHub' | 'startGitHubClone' | 'githubCloneJob'>;
export interface GitHubConnectionPanelProps {
    readonly t: FactoryTranslate;
    readonly onClose: () => void;
    readonly workspaceId: string;
    readonly workspaceTitle: string;
    readonly client: GitHubPanelClient;
}
/**
 * Single-user GitHub panel: account sign-in (device flow or PAT), repository
 * picker/create, connect/unlink, and clone. The host owns every token; the
 * panel only reads account and repository metadata.
 */
export declare function GitHubConnectionPanel(props: GitHubConnectionPanelProps): import("react").DetailedReactHTMLElement<{
    className: string;
    onClick: (event: import("react").MouseEvent<HTMLElement, MouseEvent>) => void;
}, HTMLElement>;
