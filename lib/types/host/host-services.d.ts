/**
 * Local structural typings for optional host services the factory uses.
 *
 * These DSH packages are part of the running DSH installation, not direct
 * dependencies of this plugin, so the host declares only the narrow surface it
 * calls. Optional members keep legacy Plan runs usable on a host that does not
 * provide them while Light/Full starts are refused by the capability preflight.
 */
import type { Session } from '@deepseek-ai/dsh-session';
export interface HostPermissionPresets {
    set(session: Session, name: string): void;
}
export interface HostSandboxPolicy {
    resolve(request?: {
        readonly session?: Session;
    }): {
        readonly mode: string;
        readonly workspaceRoot: string;
    };
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        permissionPresets?: HostPermissionPresets;
        sandboxPolicy?: HostSandboxPolicy;
    }
}
