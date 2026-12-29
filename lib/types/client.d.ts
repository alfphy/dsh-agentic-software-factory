import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { SessionsHook, WorkspacesHook } from './ui/contracts.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** Existing DSH Workspace UI capability; the factory only opens a session on click. */
        uiWorkspace: {
            openSession(sessionId: string): void;
        };
    }
}
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        'dsh-agentic-software-factory': string;
    }
    interface GlobalStandardProps {
        /** Workspace snapshot hook synthesized by the renderer's standard kit. */
        useWorkspaces: WorkspacesHook;
        /** Live session list hook synthesized by the renderer's standard kit. */
        useSessions: SessionsHook;
    }
}
export declare const inject: string[];
export declare function apply(ctx: ClientContext): void;
