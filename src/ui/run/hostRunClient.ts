import type { RunDetailView, RunSummaryView } from '../../factory/execution/projection.ts'
import type { GitHubAvailability } from '../../factory/execution/ports.ts'
import type {
  GitHubAuthStatus,
  GitHubCloneInput,
  GitHubCloneJobView,
  GitHubConnectInput,
  GitHubConnectionView,
  GitHubCreateRepositoryInput,
  GitHubDeviceFlowView,
  GitHubRepositoryPage,
  GitHubRepositoryView,
} from '../../factory/app/github.ts'
import type { TemplateId } from '../../factory/workflow/contracts.ts'
import type { PlanSupport } from '../../factory/workflow/plan.ts'

/**
 * Fetch client for the host-owned run routes (plan sections 6.3 and 7).
 *
 * The browser only reads and commands host runs; it never writes run storage
 * and never schedules or computes a stage. Every request is same-origin and
 * bypasses the HTTP cache. Failures are mapped to one typed error so the UI can
 * distinguish a typed route refusal (for example a stale revision) from an
 * unreachable host.
 */

/** Prefix of the owner-only host route registered by the plugin. */
export const HOST_RUNS_ROUTE_PREFIX = '/software-factory'

/** Error codes the host route's `{ error: { code, message, field? } }` envelope carries. */
export const HOST_ROUTE_ERROR_CODES = [
  'invalid-input',
  'invalid-json',
  'unsupported-template',
  'unsupported-session',
  'unsupported-approval',
  'capability-unavailable',
  'workspace-not-git',
  'workspace-dirty',
  'verification-config-missing',
  'verification-config-invalid',
  'worktree-unavailable',
  'github-preflight',
  'github-unavailable',
  'github-auth-required',
  'github-insufficient-permission',
  'github-repo-not-found',
  'github-remote-conflict',
  'github-not-git-repo',
  'github-clone-destination-exists',
  'github-clone-failed',
  'github-rate-limited',
  'github-flow-expired',
  'github-flow-denied',
  'github-device-flow-unavailable',
  'github-credential-store-unavailable',
  'github-flow-not-found',
  'active-run-conflict',
  'stale-revision',
  'stale-plan',
  'workspace-not-found',
  'run-not-found',
  'artifact-not-found',
  'forbidden',
  'not-found',
  'internal',
] as const

export type HostRouteErrorCode = (typeof HOST_ROUTE_ERROR_CODES)[number]

/**
 * A typed route refusal, plus the client-side failures that are not envelopes:
 * `network` (fetch or body read failed), `invalid-response` (the host answered
 * with something other than the documented envelope or view), and `aborted`
 * (the caller's AbortSignal cancelled the request).
 */
export type HostRunClientErrorCode = HostRouteErrorCode | 'network' | 'invalid-response' | 'aborted'

const ROUTE_ERROR_CODES: ReadonlySet<string> = new Set(HOST_ROUTE_ERROR_CODES)

export interface HostRunClientErrorOptions {
  readonly status?: number | null
  readonly field?: string | null
  readonly cause?: unknown
}

export class HostRunClientError extends Error {
  readonly code: HostRunClientErrorCode
  /** HTTP status when a response arrived; null for transport failures. */
  readonly status: number | null
  /** Request field named by an `invalid-input` envelope, when the host sent one. */
  readonly field: string | null

  constructor(code: HostRunClientErrorCode, message: string, options: HostRunClientErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.name = 'HostRunClientError'
    this.code = code
    this.status = options.status ?? null
    this.field = options.field ?? null
  }
}

export function isHostRunClientError(value: unknown): value is HostRunClientError {
  return value instanceof HostRunClientError
}

/** Body of `POST /workspaces/:workspaceId/runs` (M1 starts only new sessions). */
export interface StartRunInput {
  readonly workItemId: string
  readonly prompt: string
  readonly templateId: TemplateId
  readonly approvalMode: 'auto' | 'human'
  readonly session: { readonly mode: 'new' }
  readonly delivery?: {
    readonly mode: 'local' | 'github-pr'
    readonly draft?: boolean
    readonly baseBranch?: string | null
    readonly remote?: string | null
  } | undefined
  readonly title?: string | undefined
  readonly roleModels?: Readonly<Record<string, string>> | undefined
}

/** Body of `POST /workspaces/:workspaceId/runs/:runId/plan-decision`. */
export interface PlanDecisionInput {
  readonly expectedRevision: number
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly outcome: 'approve' | 'request_changes' | 'reject'
  readonly message?: string | null
}

/** Body of `POST /workspaces/:workspaceId/runs/:runId/plan-models`. */
export interface PlanModelsInput {
  readonly expectedRevision: number
  readonly requestId: string
  readonly planRevision: number
  readonly planHash: string
  readonly roleModels: Readonly<Record<string, string>>
}

/** Body of `POST /workspaces/:workspaceId/runs/:runId/cancel`. */
export interface CancelRunInput {
  readonly expectedRevision: number
}

export interface HostRunRequestOptions {
  readonly signal?: AbortSignal
}

/** The five host run routes, with an injectable fetch for tests. */
export interface HostRunClient {
  listRuns(workspaceId: string, options?: HostRunRequestOptions): Promise<readonly RunSummaryView[]>
  getRun(workspaceId: string, runId: string, options?: HostRunRequestOptions): Promise<RunDetailView>
  startRun(workspaceId: string, input: StartRunInput, options?: HostRunRequestOptions): Promise<RunSummaryView>
  cancelRun(
    workspaceId: string,
    runId: string,
    input: CancelRunInput,
    options?: HostRunRequestOptions,
  ): Promise<RunSummaryView>
  decidePlan(
    workspaceId: string,
    runId: string,
    input: PlanDecisionInput,
    options?: HostRunRequestOptions,
  ): Promise<RunSummaryView>
  setPlanRoleModels(
    workspaceId: string,
    runId: string,
    input: PlanModelsInput,
    options?: HostRunRequestOptions,
  ): Promise<RunSummaryView>
  agentSupport(workspaceId: string, options?: HostRunRequestOptions): Promise<PlanSupport>
  githubAvailability(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubAvailability>
  githubAuthStatus(options?: HostRunRequestOptions): Promise<GitHubAuthStatus>
  startGitHubDeviceFlow(options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>
  githubDeviceFlowStatus(flowId: string, options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>
  cancelGitHubDeviceFlow(flowId: string, options?: HostRunRequestOptions): Promise<GitHubDeviceFlowView>
  signInGitHubPat(token: string, options?: HostRunRequestOptions): Promise<GitHubAuthStatus>
  disconnectGitHub(options?: HostRunRequestOptions): Promise<GitHubAuthStatus>
  listGitHubRepositories(page: number, options?: HostRunRequestOptions): Promise<GitHubRepositoryPage>
  createGitHubRepository(
    input: GitHubCreateRepositoryInput,
    options?: HostRunRequestOptions,
  ): Promise<GitHubRepositoryView>
  githubConnection(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubConnectionView>
  connectGitHub(
    workspaceId: string,
    input: GitHubConnectInput,
    options?: HostRunRequestOptions,
  ): Promise<GitHubConnectionView>
  unlinkGitHub(workspaceId: string, options?: HostRunRequestOptions): Promise<GitHubConnectionView>
  startGitHubClone(input: GitHubCloneInput, options?: HostRunRequestOptions): Promise<GitHubCloneJobView>
  githubCloneJob(jobId: string, options?: HostRunRequestOptions): Promise<GitHubCloneJobView>
  retryDelivery(workspaceId: string, runId: string, options?: HostRunRequestOptions): Promise<RunSummaryView>
  readArtifact(
    workspaceId: string,
    runId: string,
    artifactId: string,
    options?: HostRunRequestOptions,
  ): Promise<string>
}

/** The subset of `fetch` the client calls; tests substitute it. */
export type HostFetch = (input: string, init: RequestInit) => Promise<Response>

export interface HostRunClientOptions {
  readonly fetch?: HostFetch
  /** Route prefix; defaults to `HOST_RUNS_ROUTE_PREFIX`. */
  readonly basePath?: string
}

interface HostResponseText {
  readonly ok: boolean
  readonly status: number
  readonly text: string
}

interface RunListBody {
  readonly runs?: readonly RunSummaryView[] | null
}

interface RunSummaryBody {
  readonly run?: RunSummaryView | null
}

interface RunDetailBody {
  readonly run?: RunDetailView | null
}

interface AgentSupportBody {
  readonly agentSupport?: PlanSupport | null
}

interface GitHubBody {
  readonly github?: GitHubAvailability | null
}

interface GitHubAuthBody {
  readonly auth?: GitHubAuthStatus | null
}

interface GitHubFlowBody {
  readonly flow?: GitHubDeviceFlowView | null
}

interface GitHubRepositoriesBody {
  readonly repositories?: readonly GitHubRepositoryView[] | null
  readonly page?: number | null
  readonly hasMore?: boolean | null
}

interface GitHubRepositoryBody {
  readonly repository?: GitHubRepositoryView | null
}

interface GitHubConnectionBody {
  readonly connection?: GitHubConnectionView | null
}

interface GitHubCloneBody {
  readonly job?: GitHubCloneJobView | null
}

interface ErrorEnvelopeBody {
  readonly error?: {
    readonly code?: string | null
    readonly message?: string | null
    readonly field?: string | null
  } | null
}

// `Object.prototype.toString` is the repo's boundary test for primitive string
// values (runtime `typeof` narrowing is disallowed).
function isStringValue(value: string | null | undefined): value is string {
  return Object.prototype.toString.call(value) === '[object String]'
}

function isNumberValue(value: number | null | undefined): value is number {
  return Object.prototype.toString.call(value) === '[object Number]'
}

function isBooleanValue(value: boolean | null | undefined): value is boolean {
  return Object.prototype.toString.call(value) === '[object Boolean]'
}

function isRouteErrorCode(code: string | null | undefined): code is HostRouteErrorCode {
  return code !== null && code !== undefined && ROUTE_ERROR_CODES.has(code)
}

function invalidResponse(status: number, detail: string): HostRunClientError {
  return new HostRunClientError(
    'invalid-response',
    `The factory host returned an unexpected response (HTTP ${status}): ${detail}.`,
    { status },
  )
}

function transportError(cause: unknown, signal: AbortSignal | undefined): HostRunClientError {
  if (signal?.aborted === true) {
    return new HostRunClientError('aborted', 'The host request was aborted.', { cause })
  }

  return new HostRunClientError('network', 'The factory host could not be reached.', { cause })
}

/** Parse a JSON response body without claiming it has any particular shape. */
function parseJsonBody<T extends object>(text: string): T | null {
  try {
    const parsed: T = JSON.parse(text)

    return parsed
  } catch {
    return null
  }
}

function parseErrorResponse(status: number, text: string): HostRunClientError {
  const body = parseJsonBody<ErrorEnvelopeBody>(text)
  const envelope = body?.error

  if (envelope !== undefined && envelope !== null) {
    const code = envelope.code
    const message = envelope.message

    if (isRouteErrorCode(code) && isStringValue(message)) {
      const field = isStringValue(envelope.field) ? envelope.field : null

      return new HostRunClientError(code, message, { status, field })
    }
  }

  return invalidResponse(status, 'the error envelope was missing or malformed')
}

async function performFetch(
  fetchImpl: HostFetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
): Promise<Response> {
  try {
    return await fetchImpl(url, init)
  } catch (cause) {
    throw transportError(cause, signal)
  }
}

async function requestText(
  fetchImpl: HostFetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
): Promise<HostResponseText> {
  const response = await performFetch(fetchImpl, url, init, signal)

  let text: string

  try {
    text = await response.text()
  } catch (cause) {
    throw transportError(cause, signal)
  }

  return { ok: response.ok, status: response.status, text }
}

function requestInit(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  accept: string,
  signal: AbortSignal | undefined,
  body?: string,
): RequestInit {
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers:
      body === undefined
        ? { Accept: accept }
        : { Accept: accept, 'Content-Type': 'application/json' },
  }

  if (signal !== undefined) init.signal = signal

  if (body !== undefined) init.body = body

  return init
}

/** Build the client. The default fetch is resolved at request time (same origin). */
export function createHostRunClient(options: HostRunClientOptions = {}): HostRunClient {
  const basePath = (options.basePath ?? HOST_RUNS_ROUTE_PREFIX).replace(/\/+$/, '')
  const fetchImpl: HostFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))

  const route = (workspaceId: string, suffix: string): string =>
    `${basePath}/workspaces/${encodeURIComponent(workspaceId)}${suffix}`

  const runRoute = (workspaceId: string, runId: string, suffix = ''): string =>
    route(workspaceId, `/runs/${encodeURIComponent(runId)}${suffix}`)

  return {
    async listRuns(workspaceId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/runs'),
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunListBody>(response.text)

      if (body === null) throw invalidResponse(response.status, 'the body was not JSON')

      const runs = body.runs

      if (runs === undefined || runs === null || !Array.isArray(runs)) {
        throw invalidResponse(response.status, 'the body did not carry a runs array')
      }

      return runs
    },

    async getRun(workspaceId, runId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId),
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunDetailBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async startRun(workspaceId, input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/runs'),
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunSummaryBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async cancelRun(workspaceId, runId, input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId, '/cancel'),
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunSummaryBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async decidePlan(workspaceId, runId, input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId, '/plan-decision'),
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunSummaryBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async setPlanRoleModels(workspaceId, runId, input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId, '/plan-models'),
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunSummaryBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async agentSupport(workspaceId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/agent-support'),
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<AgentSupportBody>(response.text)

      if (body === null || body.agentSupport === undefined || body.agentSupport === null) {
        throw invalidResponse(response.status, 'the body did not carry agent support')
      }

      return body.agentSupport
    },

    async githubAvailability(workspaceId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/github'),
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubBody>(response.text)

      if (body === null || body.github === undefined || body.github === null) {
        throw invalidResponse(response.status, 'the body did not carry GitHub availability')
      }

      return body.github
    },

    async githubAuthStatus(requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth`,
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubAuthBody>(response.text)

      if (body === null || body.auth === undefined || body.auth === null) {
        throw invalidResponse(response.status, 'the body did not carry GitHub auth status')
      }

      return body.auth
    },

    async startGitHubDeviceFlow(requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth/device`,
        requestInit('POST', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubFlowBody>(response.text)

      if (body === null || body.flow === undefined || body.flow === null) {
        throw invalidResponse(response.status, 'the body did not carry a device flow')
      }

      return body.flow
    },

    async githubDeviceFlowStatus(flowId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth/device/${encodeURIComponent(flowId)}`,
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubFlowBody>(response.text)

      if (body === null || body.flow === undefined || body.flow === null) {
        throw invalidResponse(response.status, 'the body did not carry a device flow')
      }

      return body.flow
    },

    async cancelGitHubDeviceFlow(flowId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth/device/${encodeURIComponent(flowId)}/cancel`,
        requestInit('POST', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubFlowBody>(response.text)

      if (body === null || body.flow === undefined || body.flow === null) {
        throw invalidResponse(response.status, 'the body did not carry a device flow')
      }

      return body.flow
    },

    async signInGitHubPat(token, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth/pat`,
        requestInit('POST', 'application/json', signal, JSON.stringify({ token })),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubAuthBody>(response.text)

      if (body === null || body.auth === undefined || body.auth === null) {
        throw invalidResponse(response.status, 'the body did not carry GitHub auth status')
      }

      return body.auth
    },

    async disconnectGitHub(requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/auth/disconnect`,
        requestInit('POST', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubAuthBody>(response.text)

      if (body === null || body.auth === undefined || body.auth === null) {
        throw invalidResponse(response.status, 'the body did not carry GitHub auth status')
      }

      return body.auth
    },

    async listGitHubRepositories(page, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/repos?page=${encodeURIComponent(String(page))}`,
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubRepositoriesBody>(response.text)

      if (
        body === null ||
        body.repositories === undefined ||
        body.repositories === null ||
        !Array.isArray(body.repositories) ||
        !isNumberValue(body.page) ||
        !isBooleanValue(body.hasMore)
      ) {
        throw invalidResponse(response.status, 'the body did not carry a repository page')
      }

      return { repositories: body.repositories, page: body.page, hasMore: body.hasMore }
    },

    async createGitHubRepository(input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/repos`,
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubRepositoryBody>(response.text)

      if (body === null || body.repository === undefined || body.repository === null) {
        throw invalidResponse(response.status, 'the body did not carry a repository')
      }

      return body.repository
    },

    async githubConnection(workspaceId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/github/connection'),
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubConnectionBody>(response.text)

      if (body === null || body.connection === undefined || body.connection === null) {
        throw invalidResponse(response.status, 'the body did not carry a repository connection')
      }

      return body.connection
    },

    async connectGitHub(workspaceId, input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/github/connection'),
        requestInit('PUT', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubConnectionBody>(response.text)

      if (body === null || body.connection === undefined || body.connection === null) {
        throw invalidResponse(response.status, 'the body did not carry a repository connection')
      }

      return body.connection
    },

    async unlinkGitHub(workspaceId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        route(workspaceId, '/github/connection'),
        requestInit('DELETE', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubConnectionBody>(response.text)

      if (body === null || body.connection === undefined || body.connection === null) {
        throw invalidResponse(response.status, 'the body did not carry a repository connection')
      }

      return body.connection
    },

    async startGitHubClone(input, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/clones`,
        requestInit('POST', 'application/json', signal, JSON.stringify(input)),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubCloneBody>(response.text)

      if (body === null || body.job === undefined || body.job === null) {
        throw invalidResponse(response.status, 'the body did not carry a clone job')
      }

      return body.job
    },

    async githubCloneJob(jobId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        `${basePath}/github/clones/${encodeURIComponent(jobId)}`,
        requestInit('GET', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<GitHubCloneBody>(response.text)

      if (body === null || body.job === undefined || body.job === null) {
        throw invalidResponse(response.status, 'the body did not carry a clone job')
      }

      return body.job
    },

    async retryDelivery(workspaceId, runId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId, '/delivery'),
        requestInit('POST', 'application/json', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      const body = parseJsonBody<RunSummaryBody>(response.text)

      if (body === null || body.run === undefined || body.run === null) {
        throw invalidResponse(response.status, 'the body did not carry a run')
      }

      return body.run
    },

    async readArtifact(workspaceId, runId, artifactId, requestOptions) {
      const signal = requestOptions?.signal

      const response = await requestText(
        fetchImpl,
        runRoute(workspaceId, runId, `/artifacts/${encodeURIComponent(artifactId)}`),
        requestInit('GET', 'text/markdown', signal),
        signal,
      )

      if (!response.ok) throw parseErrorResponse(response.status, response.text)

      return response.text
    },
  }
}
