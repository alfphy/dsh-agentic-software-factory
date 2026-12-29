/**
 * Typed application errors for the Software Factory host routes.
 *
 * The route layer maps these by `code`/`status` (or with `appErrorResponse`);
 * it never inspects message text. Engine failures are translated through
 * `engineErrorToAppError` by their stable `EngineError.code`.
 */
import { EngineError } from '../execution/engine.ts'
import type { EngineErrorCode } from '../execution/engine.ts'

/** Route-visible error codes (section 6.3 of the plan). */
export type AppErrorCode =
  | 'invalid-input'
  | 'invalid-json'
  | 'unsupported-template'
  | 'unsupported-session'
  | 'unsupported-approval'
  | 'capability-unavailable'
  | 'root-unavailable'
  | 'workspace-not-git'
  | 'workspace-dirty'
  | 'verification-config-missing'
  | 'verification-config-invalid'
  | 'worktree-unavailable'
  | 'github-preflight'
  | 'github-unavailable'
  | 'github-auth-required'
  | 'github-insufficient-permission'
  | 'github-repo-not-found'
  | 'github-remote-conflict'
  | 'github-not-git-repo'
  | 'github-clone-destination-exists'
  | 'github-clone-failed'
  | 'github-rate-limited'
  | 'github-flow-expired'
  | 'github-flow-denied'
  | 'github-device-flow-unavailable'
  | 'github-credential-store-unavailable'
  | 'github-flow-not-found'
  | 'active-run-conflict'
  | 'stale-revision'
  | 'stale-plan'
  | 'workspace-not-found'
  | 'run-not-found'
  | 'artifact-not-found'
  | 'forbidden'
  | 'not-found'
  | 'internal'

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  'invalid-input': 400,
  'invalid-json': 400,
  'unsupported-template': 422,
  'unsupported-session': 422,
  'unsupported-approval': 422,
  'capability-unavailable': 422,
  'root-unavailable': 409,
  'workspace-not-git': 422,
  'workspace-dirty': 409,
  'verification-config-missing': 422,
  'verification-config-invalid': 422,
  'worktree-unavailable': 422,
  'github-preflight': 422,
  'github-unavailable': 422,
  'github-auth-required': 401,
  'github-insufficient-permission': 403,
  'github-repo-not-found': 404,
  'github-remote-conflict': 409,
  'github-not-git-repo': 422,
  'github-clone-destination-exists': 409,
  'github-clone-failed': 422,
  'github-rate-limited': 429,
  'github-flow-expired': 410,
  'github-flow-denied': 403,
  'github-device-flow-unavailable': 422,
  'github-credential-store-unavailable': 503,
  'github-flow-not-found': 404,
  'active-run-conflict': 409,
  'stale-revision': 409,
  'stale-plan': 409,
  'workspace-not-found': 404,
  'run-not-found': 404,
  'artifact-not-found': 404,
  forbidden: 403,
  'not-found': 404,
  internal: 500,
}

export function appErrorStatus(code: AppErrorCode): number {
  return STATUS_BY_CODE[code]
}

const INTERNAL_MESSAGE = 'The run service could not complete the request.'

export class AppError extends Error {
  readonly code: AppErrorCode
  readonly status: number
  /** Set for field-addressed input errors such as `invalid-input`. */
  readonly field: string | null

  constructor(code: AppErrorCode, message: string, field: string | null = null, options?: ErrorOptions) {
    super(message, options)
    this.name = 'AppError'
    this.code = code
    this.status = STATUS_BY_CODE[code]
    this.field = field
  }
}

export interface AppErrorEnvelope {
  readonly error: {
    readonly code: AppErrorCode
    readonly message: string
    readonly field?: string
  }
}

export interface AppErrorResponse {
  readonly status: number
  readonly body: AppErrorEnvelope
}

/** Serialize one typed app error to the route error envelope. */
export function appErrorEnvelope(error: AppError): AppErrorEnvelope {
  if (error.field === null) {
    return { error: { code: error.code, message: error.message } }
  }

  return { error: { code: error.code, message: error.message, field: error.field } }
}

/** Status plus envelope for one typed app error; the route layer writes both. */
export function appErrorResponse(error: AppError): AppErrorResponse {
  return { status: error.status, body: appErrorEnvelope(error) }
}

const ENGINE_CODES: Record<EngineErrorCode, AppErrorCode> = {
  'invalid-input': 'invalid-input',
  'unsupported-template': 'unsupported-template',
  'unsupported-session': 'unsupported-session',
  'unsupported-approval': 'unsupported-approval',
  'capability-unavailable': 'capability-unavailable',
  'root-unavailable': 'root-unavailable',
  'workspace-not-git': 'workspace-not-git',
  'workspace-dirty': 'workspace-dirty',
  'verification-config-missing': 'verification-config-missing',
  'verification-config-invalid': 'verification-config-invalid',
  'worktree-unavailable': 'worktree-unavailable',
  'github-preflight': 'github-preflight',
  'github-unavailable': 'github-unavailable',
  'active-run-conflict': 'active-run-conflict',
  'workspace-not-found': 'workspace-not-found',
  'run-not-found': 'run-not-found',
  'stale-revision': 'stale-revision',
  'stale-plan': 'stale-plan',
  'engine-disposed': 'internal',
  'storage-failed': 'internal',
}

/**
 * Translate a typed engine failure into a route-facing app error. Mapping is
 * by `EngineError.code`, never by message text.
 */
export function engineErrorToAppError(error: EngineError): AppError {
  const code = ENGINE_CODES[error.code]

  if (code !== 'internal') {
    return new AppError(code, error.message, error.field, { cause: error })
  }

  if (error.code === 'engine-disposed') {
    return new AppError('internal', 'The run service is unavailable.', null, { cause: error })
  }

  return new AppError('internal', 'The run store is unavailable.', null, { cause: error })
}

/** Safe internal error for failures that are not typed engine/app errors. */
export function internalAppError(cause?: Error): AppError {
  if (cause === undefined) return new AppError('internal', INTERNAL_MESSAGE)

  return new AppError('internal', INTERNAL_MESSAGE, null, { cause })
}
