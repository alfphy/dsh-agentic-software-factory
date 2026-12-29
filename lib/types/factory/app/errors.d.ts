/**
 * Typed application errors for the Software Factory host routes.
 *
 * The route layer maps these by `code`/`status` (or with `appErrorResponse`);
 * it never inspects message text. Engine failures are translated through
 * `engineErrorToAppError` by their stable `EngineError.code`.
 */
import { EngineError } from '../execution/engine.ts';
/** Route-visible error codes (section 6.3 of the plan). */
export type AppErrorCode = 'invalid-input' | 'invalid-json' | 'unsupported-template' | 'unsupported-session' | 'unsupported-approval' | 'capability-unavailable' | 'root-unavailable' | 'workspace-not-git' | 'workspace-dirty' | 'verification-config-missing' | 'verification-config-invalid' | 'worktree-unavailable' | 'github-preflight' | 'github-unavailable' | 'github-auth-required' | 'github-insufficient-permission' | 'github-repo-not-found' | 'github-remote-conflict' | 'github-not-git-repo' | 'github-clone-destination-exists' | 'github-clone-failed' | 'github-rate-limited' | 'github-flow-expired' | 'github-flow-denied' | 'github-device-flow-unavailable' | 'github-credential-store-unavailable' | 'github-flow-not-found' | 'active-run-conflict' | 'stale-revision' | 'stale-plan' | 'workspace-not-found' | 'run-not-found' | 'artifact-not-found' | 'forbidden' | 'not-found' | 'internal';
export declare function appErrorStatus(code: AppErrorCode): number;
export declare class AppError extends Error {
    readonly code: AppErrorCode;
    readonly status: number;
    /** Set for field-addressed input errors such as `invalid-input`. */
    readonly field: string | null;
    constructor(code: AppErrorCode, message: string, field?: string | null, options?: ErrorOptions);
}
export interface AppErrorEnvelope {
    readonly error: {
        readonly code: AppErrorCode;
        readonly message: string;
        readonly field?: string;
    };
}
export interface AppErrorResponse {
    readonly status: number;
    readonly body: AppErrorEnvelope;
}
/** Serialize one typed app error to the route error envelope. */
export declare function appErrorEnvelope(error: AppError): AppErrorEnvelope;
/** Status plus envelope for one typed app error; the route layer writes both. */
export declare function appErrorResponse(error: AppError): AppErrorResponse;
/**
 * Translate a typed engine failure into a route-facing app error. Mapping is
 * by `EngineError.code`, never by message text.
 */
export declare function engineErrorToAppError(error: EngineError): AppError;
/** Safe internal error for failures that are not typed engine/app errors. */
export declare function internalAppError(cause?: Error): AppError;
