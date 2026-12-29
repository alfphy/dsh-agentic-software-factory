/**
 * Host routes for the Software Factory runs API (plan section 6.3).
 *
 * One owner-only `webServer` prefix route at `/software-factory` is registered
 * with `auth: 'required'`. The Node adapter reads the admitted peer and the
 * request, while the pure {@link handleRequest} seam takes
 * `{ principalKind, method, path, body }` and returns `{ status, headers, json,
 * text }` so every dispatch and validation rule is testable without a host.
 *
 * The route layer validates shape and maps typed `AppError`s by `code`; it
 * only calls the application service and never reads or writes run storage
 * itself. Responses carry `Cache-Control: no-store`.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
// Type-only: pulls the Context merge that declares `ctx.webServer`.
import type {} from '@deepseek-ai/dsh-host-webserver'
import { z } from 'zod'
import { AppError, appErrorResponse, internalAppError } from '../factory/app/errors.ts'
import type { AppErrorEnvelope } from '../factory/app/errors.ts'
import type { FactoryService } from '../factory/app/index.ts'
import type { GitHubAvailability } from '../factory/execution/ports.ts'
import type { PlanSupport } from '../factory/workflow/plan.ts'
import { utf8ByteLength } from '../factory/artifacts/index.ts'
import type { RunDetailView, RunSummaryView } from '../factory/execution/projection.ts'
import type {
  GitHubAuthStatus,
  GitHubCloneJobView,
  GitHubConnectionView,
  GitHubDeviceFlowView,
  GitHubRepositoryPage,
  GitHubRepositoryView,
} from '../factory/app/github.ts'

/** The one prefix route; every request under it requires a live owner peer. */
export const HOST_ROUTE_PREFIX = '/software-factory'

/** Maximum accepted request body size (32 KiB, measured in UTF-8 bytes). */
export const MAX_ROUTE_BODY_BYTES = 32 * 1024

const JSON_CONTENT_TYPE = 'application/json; charset=utf-8'

const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8'

const TEXT_CONTENT_TYPE = 'text/plain; charset=utf-8'

const NO_STORE = 'no-store'

const OWNER_REQUIRED_MESSAGE = 'Owner access is required.'

const NOT_FOUND_MESSAGE = 'The requested host route was not found.'

const INVALID_JSON_MESSAGE = 'The request body must be valid JSON.'

/** `GET /workspaces/:workspaceId/runs` response body. */
export interface HostRunListPayload {
  readonly runs: readonly RunSummaryView[]
}

/** `GET`/`POST`/`cancel` success body; the detail route carries `RunDetailView`. */
export interface HostRunPayload {
  readonly run: RunSummaryView | RunDetailView
}

/** `GET /workspaces/:workspaceId/github` response body. */
export interface HostGitHubPayload {
  readonly github: GitHubAvailability
}

/** `GET /workspaces/:workspaceId/agent-support` response body. */
export interface HostAgentSupportPayload {
  readonly agentSupport: PlanSupport
}

/** `GET /github/auth` and sign-in command success bodies. */
export interface HostGitHubAuthPayload {
  readonly auth: GitHubAuthStatus
}

/** Device-flow start/status/cancel body. */
export interface HostGitHubDeviceFlowPayload {
  readonly flow: GitHubDeviceFlowView
}

/** `GET /github/repos` body. */
export interface HostGitHubRepositoryPagePayload {
  readonly repositories: GitHubRepositoryPage['repositories']
  readonly page: number
  readonly hasMore: boolean
}

/** `POST /github/repos` body. */
export interface HostGitHubRepositoryPayload {
  readonly repository: GitHubRepositoryView
}

/** Connection read/connect/unlink body. */
export interface HostGitHubConnectionPayload {
  readonly connection: GitHubConnectionView
}

/** Clone start/status body. */
export interface HostGitHubClonePayload {
  readonly job: GitHubCloneJobView
}

/** Parsed JSON payload of a JSON route. */
export type HostRouteJson =
  | HostRunListPayload
  | HostRunPayload
  | HostGitHubPayload
  | HostAgentSupportPayload
  | HostGitHubAuthPayload
  | HostGitHubDeviceFlowPayload
  | HostGitHubRepositoryPagePayload
  | HostGitHubRepositoryPayload
  | HostGitHubConnectionPayload
  | HostGitHubClonePayload
  | AppErrorEnvelope

/**
 * The pure request seam. `path` is the full pathname including the prefix; a
 * query string is ignored. `body` is the raw text of a POST body, `null` when
 * the request carries none.
 */
export interface HostRouteRequest {
  readonly principalKind: string | null
  readonly method: string
  readonly path: string
  readonly body: string | null
}

/** A route result: JSON for API and error responses, text for artifacts. */
export interface HostRouteResponse {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  /** Parsed JSON envelope for JSON routes; `null` for the artifact route. */
  readonly json: HostRouteJson | null
  /** Decoded Markdown for the artifact route; `null` for JSON routes. */
  readonly text: string | null
}

/** Registers the owner-only prefix route for `service`; returns its disposer. */
export type HostRouteRegistrar = (ctx: Context, service: FactoryService) => () => void

const startRunBodySchema = z.strictObject({
  workItemId: z.string(),
  prompt: z.string(),
  templateId: z.string(),
  approvalMode: z.string(),
  session: z.strictObject({ mode: z.string() }),
  delivery: z
    .strictObject({
      mode: z.string(),
      draft: z.boolean().optional(),
      baseBranch: z.string().nullable().optional(),
      remote: z.string().nullable().optional(),
    })
    .optional(),
  title: z.string().optional(),
  roleModels: z.record(z.string(), z.string()).optional(),
})

const cancelRunBodySchema = z.strictObject({
  expectedRevision: z.number().int(),
})

const planDecisionBodySchema = z.strictObject({
  expectedRevision: z.number().int(),
  requestId: z.string(),
  planRevision: z.number().int(),
  planHash: z.string(),
  outcome: z.enum(['approve', 'request_changes', 'reject']),
  message: z.string().nullable().optional(),
})

const planModelsBodySchema = z.strictObject({
  expectedRevision: z.number().int(),
  requestId: z.string(),
  planRevision: z.number().int(),
  planHash: z.string(),
  roleModels: z.record(z.string(), z.string()),
})

const githubPatBodySchema = z.strictObject({
  token: z.string(),
})

const githubCreateRepositoryBodySchema = z.strictObject({
  name: z.string(),
  description: z.string().optional(),
  private: z.boolean().optional(),
})

const githubConnectBodySchema = z.strictObject({
  owner: z.string(),
  repo: z.string(),
  replaceRemote: z.boolean().optional(),
  initGit: z.boolean().optional(),
})

const githubCloneBodySchema = z.strictObject({
  owner: z.string(),
  repo: z.string(),
  parentDirectory: z.string(),
  directoryName: z.string().optional(),
})

function jsonResult(status: number, json: HostRouteJson): HostRouteResponse {
  return {
    status,
    headers: { 'content-type': JSON_CONTENT_TYPE, 'cache-control': NO_STORE },
    json,
    text: null,
  }
}

function artifactResult(text: string, format: 'markdown' | 'text'): HostRouteResponse {
  return {
    status: 200,
    headers: {
      'content-type': format === 'text' ? TEXT_CONTENT_TYPE : MARKDOWN_CONTENT_TYPE,
      'cache-control': NO_STORE,
    },
    json: null,
    text,
  }
}

function errorResult(error: AppError): HostRouteResponse {
  const response = appErrorResponse(error)

  return jsonResult(response.status, response.body)
}

function notFound(): HostRouteResponse {
  return errorResult(new AppError('not-found', NOT_FOUND_MESSAGE))
}

interface JsonParseOk {
  readonly ok: true
  readonly value: unknown
}

interface JsonParseFailed {
  readonly ok: false
}

/** `JSON.parse` isolated so malformed text never escapes as an exception. */
function parseJson(text: string): JsonParseOk | JsonParseFailed {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

/** Map the first zod issue to a field-addressed `invalid-input`. */
function validationError(error: z.ZodError): AppError {
  const issue = error.issues[0]

  if (issue === undefined) {
    return new AppError('invalid-input', 'The request body is invalid.')
  }

  const parent = issue.path.map(String).join('.')

  if (issue.code === 'unrecognized_keys') {
    const key = issue.keys[0] ?? ''
    const field = parent.length === 0 ? key : `${parent}.${key}`

    return new AppError('invalid-input', `Unknown field "${field}".`, field)
  }

  if (parent.length === 0) {
    return new AppError('invalid-input', 'The request body must be a JSON object.')
  }

  if (issue.code === 'invalid_type') {
    return new AppError('invalid-input', `Field "${parent}" is invalid: expected ${issue.expected}.`, parent)
  }

  return new AppError('invalid-input', `Field "${parent}" is invalid: ${issue.message}`, parent)
}

/** Enforce the body byte cap; `null` when the body is absent (JSON parse fails later). */
function bodySizeError(body: string | null): AppError | null {
  if (body !== null && utf8ByteLength(body) > MAX_ROUTE_BODY_BYTES) {
    return new AppError('invalid-input', `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`)
  }

  return null
}

/** Run one service call and translate app failures to the error envelope. */
async function call(work: () => Promise<HostRouteResponse>): Promise<HostRouteResponse> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof AppError) return errorResult(error)

    if (error instanceof Error) return errorResult(internalAppError(error))

    return errorResult(internalAppError())
  }
}

type ParsedRouteBody<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly response: HostRouteResponse }

/** Validate one JSON body against its strict schema. */
function parseRouteBody<T>(schema: z.ZodType<T>, body: string | null): ParsedRouteBody<T> {
  const sizeError = bodySizeError(body)

  if (sizeError !== null) return { ok: false, response: errorResult(sizeError) }

  const parsed = parseJson(body ?? '')

  if (!parsed.ok) return { ok: false, response: errorResult(new AppError('invalid-json', INVALID_JSON_MESSAGE)) }

  const validation = schema.safeParse(parsed.value)

  if (!validation.success) return { ok: false, response: errorResult(validationError(validation.error)) }

  return { ok: true, data: validation.data }
}

interface RunsTarget {
  readonly kind: 'runs'
  readonly workspaceId: string
}

interface RunTarget {
  readonly kind: 'run'
  readonly workspaceId: string
  readonly runId: string
}

interface CancelTarget {
  readonly kind: 'cancel'
  readonly workspaceId: string
  readonly runId: string
}

interface ArtifactTarget {
  readonly kind: 'artifact'
  readonly workspaceId: string
  readonly runId: string
  readonly artifactId: string
}

interface PlanDecisionTarget {
  readonly kind: 'plan-decision'
  readonly workspaceId: string
  readonly runId: string
}

interface PlanModelsTarget {
  readonly kind: 'plan-models'
  readonly workspaceId: string
  readonly runId: string
}

interface GitHubTarget {
  readonly kind: 'github'
  readonly workspaceId: string
}

interface DeliveryTarget {
  readonly kind: 'delivery'
  readonly workspaceId: string
  readonly runId: string
}

interface AgentSupportTarget {
  readonly kind: 'agent-support'
  readonly workspaceId: string
}

interface GitHubConnectionTarget {
  readonly kind: 'github-connection'
  readonly workspaceId: string
}

interface GitHubAuthTarget {
  readonly kind: 'github-auth'
}

interface GitHubDeviceStartTarget {
  readonly kind: 'github-device-start'
}

interface GitHubDeviceFlowTarget {
  readonly kind: 'github-device-flow'
  readonly flowId: string
}

interface GitHubDeviceCancelTarget {
  readonly kind: 'github-device-cancel'
  readonly flowId: string
}

interface GitHubPatTarget {
  readonly kind: 'github-pat'
}

interface GitHubDisconnectTarget {
  readonly kind: 'github-disconnect'
}

interface GitHubReposTarget {
  readonly kind: 'github-repos'
  readonly page: number
}

interface GitHubCloneStartTarget {
  readonly kind: 'github-clone-start'
}

interface GitHubCloneTarget {
  readonly kind: 'github-clone'
  readonly jobId: string
}

type RouteTarget =
  | RunsTarget
  | RunTarget
  | CancelTarget
  | ArtifactTarget
  | PlanDecisionTarget
  | PlanModelsTarget
  | GitHubTarget
  | GitHubConnectionTarget
  | GitHubAuthTarget
  | GitHubDeviceStartTarget
  | GitHubDeviceFlowTarget
  | GitHubDeviceCancelTarget
  | GitHubPatTarget
  | GitHubDisconnectTarget
  | GitHubReposTarget
  | GitHubCloneStartTarget
  | GitHubCloneTarget
  | DeliveryTarget
  | AgentSupportTarget

/** Decode the documented route shapes; anything else is not a route. */
function parsePath(path: string): RouteTarget | null {
  const queryAt = path.indexOf('?')
  const pathname = queryAt === -1 ? path : path.slice(0, queryAt)
  const query = queryAt === -1 ? '' : path.slice(queryAt + 1)

  if (!pathname.startsWith(`${HOST_ROUTE_PREFIX}/`)) return null

  const rawSegments = pathname.slice(HOST_ROUTE_PREFIX.length + 1).split('/')

  if (rawSegments.some(segment => segment.length === 0)) return null

  let segments: string[]

  try {
    segments = rawSegments.map(segment => decodeURIComponent(segment))
  } catch {
    return null
  }

  if (segments[0] === 'github') {
    if (segments[1] === 'auth') {
      if (segments.length === 2) return { kind: 'github-auth' }

      if (segments[2] === 'device') {
        if (segments.length === 3) return { kind: 'github-device-start' }

        const flowId = segments[3]

        if (flowId !== undefined && segments.length === 4) {
          return { kind: 'github-device-flow', flowId }
        }

        if (flowId !== undefined && segments.length === 5 && segments[4] === 'cancel') {
          return { kind: 'github-device-cancel', flowId }
        }
      }

      if (segments[2] === 'pat' && segments.length === 3) return { kind: 'github-pat' }

      if (segments[2] === 'disconnect' && segments.length === 3) return { kind: 'github-disconnect' }

      return null
    }

    if (segments[1] === 'repos' && segments.length === 2) {
      const pageValue = new URLSearchParams(query).get('page')
      const page = pageValue === null || pageValue.length === 0 ? 1 : /^[0-9]+$/.test(pageValue) ? Number(pageValue) : 0

      return { kind: 'github-repos', page }
    }

    if (segments[1] === 'clones') {
      if (segments.length === 2) return { kind: 'github-clone-start' }

      const jobId = segments[2]

      if (jobId !== undefined && segments.length === 3) return { kind: 'github-clone', jobId }
    }

    return null
  }

  if (segments[0] !== 'workspaces') return null

  const workspaceId = segments[1]

  if (workspaceId === undefined) return null

  if (segments[2] === 'github') {
    if (segments.length === 3) return { kind: 'github', workspaceId }

    if (segments.length === 4 && segments[3] === 'connection') {
      return { kind: 'github-connection', workspaceId }
    }

    return null
  }

  if (segments[2] === 'agent-support' && segments.length === 3) {
    return { kind: 'agent-support', workspaceId }
  }

  if (segments[2] !== 'runs') return null

  const runId = segments[3]

  if (runId === undefined) return { kind: 'runs', workspaceId }

  if (segments.length === 4) return { kind: 'run', workspaceId, runId }

  if (segments.length === 5 && segments[4] === 'cancel') return { kind: 'cancel', workspaceId, runId }

  if (segments.length === 5 && segments[4] === 'plan-decision') {
    return { kind: 'plan-decision', workspaceId, runId }
  }

  if (segments.length === 5 && segments[4] === 'plan-models') {
    return { kind: 'plan-models', workspaceId, runId }
  }

  if (segments.length === 5 && segments[4] === 'delivery') {
    return { kind: 'delivery', workspaceId, runId }
  }

  if (segments.length === 6 && segments[4] === 'artifacts') {
    const artifactId = segments[5]

    if (artifactId !== undefined) return { kind: 'artifact', workspaceId, runId, artifactId }
  }

  return null
}

async function startRun(service: FactoryService, workspaceId: string, body: string | null): Promise<HostRouteResponse> {
  const sizeError = bodySizeError(body)

  if (sizeError !== null) return errorResult(sizeError)

  const parsed = parseJson(body ?? '')

  if (!parsed.ok) return errorResult(new AppError('invalid-json', INVALID_JSON_MESSAGE))

  const validation = startRunBodySchema.safeParse(parsed.value)

  if (!validation.success) return errorResult(validationError(validation.error))

  return call(async () => {
    const run = await service.startRun(workspaceId, validation.data)

    return jsonResult(201, { run })
  })
}

async function cancelRun(
  service: FactoryService,
  workspaceId: string,
  runId: string,
  body: string | null,
): Promise<HostRouteResponse> {
  const sizeError = bodySizeError(body)

  if (sizeError !== null) return errorResult(sizeError)

  const parsed = parseJson(body ?? '')

  if (!parsed.ok) return errorResult(new AppError('invalid-json', INVALID_JSON_MESSAGE))

  const validation = cancelRunBodySchema.safeParse(parsed.value)

  if (!validation.success) return errorResult(validationError(validation.error))

  return call(async () => {
    const run = await service.cancelRun(workspaceId, runId, validation.data.expectedRevision)

    return jsonResult(200, { run })
  })
}

async function decidePlan(
  service: FactoryService,
  workspaceId: string,
  runId: string,
  body: string | null,
): Promise<HostRouteResponse> {
  const sizeError = bodySizeError(body)

  if (sizeError !== null) return errorResult(sizeError)

  const parsed = parseJson(body ?? '')

  if (!parsed.ok) return errorResult(new AppError('invalid-json', INVALID_JSON_MESSAGE))

  const validation = planDecisionBodySchema.safeParse(parsed.value)

  if (!validation.success) return errorResult(validationError(validation.error))

  return call(async () => {
    const run = await service.decidePlan(workspaceId, runId, {
      expectedRevision: validation.data.expectedRevision,
      requestId: validation.data.requestId,
      planRevision: validation.data.planRevision,
      planHash: validation.data.planHash,
      outcome: validation.data.outcome,
      message: validation.data.message ?? null,
    })

    return jsonResult(200, { run })
  })
}

async function updatePlanModels(
  service: FactoryService,
  workspaceId: string,
  runId: string,
  body: string | null,
): Promise<HostRouteResponse> {
  const sizeError = bodySizeError(body)

  if (sizeError !== null) return errorResult(sizeError)

  const parsed = parseJson(body ?? '')

  if (!parsed.ok) return errorResult(new AppError('invalid-json', INVALID_JSON_MESSAGE))

  const validation = planModelsBodySchema.safeParse(parsed.value)

  if (!validation.success) return errorResult(validationError(validation.error))

  return call(async () => {
    const run = await service.setPlanRoleModels(workspaceId, runId, {
      expectedRevision: validation.data.expectedRevision,
      requestId: validation.data.requestId,
      planRevision: validation.data.planRevision,
      planHash: validation.data.planHash,
      roleModels: validation.data.roleModels,
    })

    return jsonResult(200, { run })
  })
}

async function githubPat(service: FactoryService, body: string | null): Promise<HostRouteResponse> {
  const parsed = parseRouteBody(githubPatBodySchema, body)

  if (!parsed.ok) return parsed.response

  return call(async () => jsonResult(200, { auth: await service.signInGitHubPat(parsed.data.token) }))
}

async function githubCreateRepository(
  service: FactoryService,
  body: string | null,
): Promise<HostRouteResponse> {
  const parsed = parseRouteBody(githubCreateRepositoryBodySchema, body)

  if (!parsed.ok) return parsed.response

  return call(async () =>
    jsonResult(201, {
      repository: await service.createGitHubRepository({
        name: parsed.data.name,
        description: parsed.data.description,
        private: parsed.data.private ?? true,
      }),
    }),
  )
}

async function githubConnect(
  service: FactoryService,
  workspaceId: string,
  body: string | null,
): Promise<HostRouteResponse> {
  const parsed = parseRouteBody(githubConnectBodySchema, body)

  if (!parsed.ok) return parsed.response

  return call(async () =>
    jsonResult(200, {
      connection: await service.connectGitHub(workspaceId, {
        owner: parsed.data.owner,
        repo: parsed.data.repo,
        replaceRemote: parsed.data.replaceRemote,
        initGit: parsed.data.initGit,
      }),
    }),
  )
}

async function githubCloneStart(
  service: FactoryService,
  body: string | null,
): Promise<HostRouteResponse> {
  const parsed = parseRouteBody(githubCloneBodySchema, body)

  if (!parsed.ok) return parsed.response

  return call(async () =>
    jsonResult(202, {
      job: await service.startGitHubClone({
        owner: parsed.data.owner,
        repo: parsed.data.repo,
        parentDirectory: parsed.data.parentDirectory,
        directoryName: parsed.data.directoryName,
      }),
    }),
  )
}

/**
 * Handle one host route request. Owner admission is checked first: a missing
 * or non-owner principal gets 403 before any path, body, or service work.
 */
export async function handleRequest(service: FactoryService, request: HostRouteRequest): Promise<HostRouteResponse> {
  if (request.principalKind !== 'owner') {
    return errorResult(new AppError('forbidden', OWNER_REQUIRED_MESSAGE))
  }

  const target = parsePath(request.path)

  if (target === null) return notFound()

  const method = request.method.toUpperCase()

  switch (target.kind) {
    case 'runs':
      if (method === 'GET') {
        return call(async () => jsonResult(200, { runs: await service.listRuns(target.workspaceId) }))
      }

      if (method === 'POST') return startRun(service, target.workspaceId, request.body)

      return notFound()

    case 'run':
      if (method !== 'GET') return notFound()

      return call(async () => jsonResult(200, { run: await service.getRun(target.workspaceId, target.runId) }))

    case 'cancel':
      if (method !== 'POST') return notFound()

      return cancelRun(service, target.workspaceId, target.runId, request.body)

    case 'plan-decision':
      if (method !== 'POST') return notFound()

      return decidePlan(service, target.workspaceId, target.runId, request.body)

    case 'plan-models':
      if (method !== 'POST') return notFound()

      return updatePlanModels(service, target.workspaceId, target.runId, request.body)

    case 'github':
      if (method !== 'GET') return notFound()

      return call(async () =>
        jsonResult(200, { github: await service.githubAvailability(target.workspaceId) }),
      )

    case 'github-connection':
      if (method === 'GET') {
        return call(async () =>
          jsonResult(200, { connection: await service.githubConnection(target.workspaceId) }),
        )
      }

      if (method === 'PUT') {
        return githubConnect(service, target.workspaceId, request.body)
      }

      if (method === 'DELETE') {
        return call(async () =>
          jsonResult(200, { connection: await service.unlinkGitHub(target.workspaceId) }),
        )
      }

      return notFound()

    case 'github-auth':
      if (method !== 'GET') return notFound()

      return call(async () => jsonResult(200, { auth: await service.githubAuthStatus() }))

    case 'github-device-start':
      if (method !== 'POST') return notFound()

      return call(async () => jsonResult(200, { flow: await service.startGitHubDeviceFlow() }))

    case 'github-device-flow':
      if (method !== 'GET') return notFound()

      return call(async () =>
        jsonResult(200, { flow: await service.githubDeviceFlowStatus(target.flowId) }),
      )

    case 'github-device-cancel':
      if (method !== 'POST') return notFound()

      return call(async () =>
        jsonResult(200, { flow: await service.cancelGitHubDeviceFlow(target.flowId) }),
      )

    case 'github-pat':
      if (method !== 'POST') return notFound()

      return githubPat(service, request.body)

    case 'github-disconnect':
      if (method !== 'POST') return notFound()

      return call(async () => jsonResult(200, { auth: await service.disconnectGitHub() }))

    case 'github-repos':
      if (method === 'GET') {
        return call(async () => {
          const result = await service.listGitHubRepositories(target.page)

          return jsonResult(200, {
            repositories: result.repositories,
            page: result.page,
            hasMore: result.hasMore,
          })
        })
      }

      if (method === 'POST') return githubCreateRepository(service, request.body)

      return notFound()

    case 'github-clone-start':
      if (method !== 'POST') return notFound()

      return githubCloneStart(service, request.body)

    case 'github-clone':
      if (method !== 'GET') return notFound()

      return call(async () => jsonResult(200, { job: await service.githubCloneJob(target.jobId) }))

    case 'delivery':
      if (method !== 'POST') return notFound()

      return call(async () =>
        jsonResult(200, {
          run: await service.retryDelivery(target.workspaceId, target.runId),
        }),
      )

    case 'agent-support':
      if (method !== 'GET') return notFound()

      return call(async () =>
        jsonResult(200, { agentSupport: await service.agentSupport(target.workspaceId) }),
      )

    case 'artifact':
      if (method !== 'GET') return notFound()

      return call(async () => {
        const result = await service.readArtifact(target.workspaceId, target.runId, target.artifactId)

        return artifactResult(new TextDecoder().decode(result.data), result.ref.format)
      })

    default:
      return notFound()
  }
}

interface RoutePeer {
  readonly principal: { readonly kind: string }
}

function requestPath(url: string | undefined): string {
  const target = url ?? '/'
  const queryAt = target.indexOf('?')

  return queryAt === -1 ? target : target.slice(0, queryAt)
}

type BodyRead =
  | { readonly ok: true; readonly body: string | null }
  | { readonly ok: false; readonly tooLarge: boolean }

/** Read at most the body cap; the rest is drained without being buffered. */
async function readRequestBody(req: IncomingMessage): Promise<BodyRead> {
  const chunks: Buffer[] = []
  let size = 0
  let tooLarge = false

  try {
    for await (const chunk of req) {
      const buffer = Buffer.from(chunk)

      size += buffer.byteLength

      if (size > MAX_ROUTE_BODY_BYTES) {
        tooLarge = true
        chunks.length = 0
        continue
      }

      chunks.push(buffer)
    }
  } catch {
    return { ok: false, tooLarge: false }
  }

  if (tooLarge) return { ok: false, tooLarge: true }

  return { ok: true, body: size === 0 ? null : Buffer.concat(chunks).toString('utf8') }
}

function writeRouteResponse(res: ServerResponse, result: HostRouteResponse): void {
  const body = result.json === null ? result.text ?? '' : JSON.stringify(result.json)

  res.statusCode = result.status

  for (const [name, value] of Object.entries(result.headers)) res.setHeader(name, value)

  res.setHeader('content-length', Buffer.byteLength(body, 'utf8'))
  res.end(body)
}

/** Node adapter: owner check, request body read, pure dispatch, response write. */
async function serveNodeRequest(
  service: FactoryService,
  req: IncomingMessage,
  res: ServerResponse,
  peer: RoutePeer | undefined,
): Promise<void> {
  if (res.destroyed) return

  const principalKind = peer?.principal.kind ?? null

  if (principalKind !== 'owner') {
    writeRouteResponse(res, errorResult(new AppError('forbidden', OWNER_REQUIRED_MESSAGE)))

    return
  }

  const method = req.method ?? 'GET'
  const path = requestPath(req.url)
  let body: string | null = null

  if (method.toUpperCase() === 'POST' || method.toUpperCase() === 'PUT') {
    const read = await readRequestBody(req)

    if (!read.ok) {
      const error = read.tooLarge
        ? new AppError('invalid-input', `Request body exceeds ${MAX_ROUTE_BODY_BYTES} bytes.`)
        : new AppError('invalid-json', INVALID_JSON_MESSAGE)

      writeRouteResponse(res, errorResult(error))

      return
    }

    body = read.body
  }

  writeRouteResponse(res, await handleRequest(service, { principalKind, method, path, body }))
}

export const registerHostRoutes: HostRouteRegistrar = (ctx, service) => ctx.webServer.register({
  kind: 'prefix',
  path: HOST_ROUTE_PREFIX,
  auth: 'required',
  handler: async (req, res, peer) => {
    await serveNodeRequest(service, req, res, peer)
  },
})
