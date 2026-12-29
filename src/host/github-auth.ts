/**
 * GitHub account authentication: OAuth device flow and personal-access-token
 * fallback, backed by the host credential record.
 *
 * Tokens and device codes live only in host memory or in the credential
 * record; the views returned by this module never contain either. Pending
 * device flows are in-memory only, so a host restart simply drops them.
 */
import { z } from 'zod'
import type { CredentialKey, CredentialProvider, CredentialRecord } from '@deepseek-ai/dsh-credentials'
import type { Context } from '@deepseek-ai/cordis'
import { AppError } from '../factory/app/errors.ts'
import type {
  GitHubAccountView,
  GitHubAuthStatus,
  GitHubDeviceFlowState,
  GitHubDeviceFlowView,
} from '../factory/app/github.ts'
import { GITHUB_API_BASE, GITHUB_LOGIN_BASE, GitHubApiError } from './github-api.ts'
import type { GitHubApi, GitHubApiResponse } from './github-api.ts'

/** Credential record key inside the host credential service. */
export const GITHUB_CREDENTIAL_KEY = 'dsh-agentic-software-factory/github'

const DEVICE_SCOPE = 'read:user repo'

export interface GitHubCredential {
  readonly accessToken: string
  readonly tokenType: string
  readonly host: 'github.com'
  readonly account: GitHubAccountView
  readonly scopes: readonly string[] | null
  readonly source: 'oauth' | 'pat'
  readonly obtainedAt: number
}

export interface GitHubCredentialStore {
  read(): Promise<GitHubCredential | null>
  write(record: GitHubCredential): Promise<void>
  delete(): Promise<void>
}

const accountSchema = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
})

const credentialSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.string(),
  host: z.literal('github.com'),
  account: accountSchema,
  scopes: z.array(z.string()).nullable().optional(),
  source: z.enum(['oauth', 'pat']),
  obtainedAt: z.number(),
})

const apiAccountSchema = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
})

const deviceCodeSchema = z.object({
  device_code: z.string(),
  user_code: z.string(),
  verification_uri: z.string(),
  expires_in: z.number(),
  interval: z.number().optional(),
})

const tokenResponseSchema = z.object({
  access_token: z.string().optional(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
  error: z.string().optional(),
})

function credentialFromRecord(record: CredentialRecord | undefined): GitHubCredential | null {
  if (record === undefined || record.kind !== 'grant') return null

  const parsed = credentialSchema.safeParse(record.payload)

  if (!parsed.success) return null

  const value = parsed.data

  return {
    accessToken: value.accessToken,
    tokenType: value.tokenType,
    host: 'github.com',
    account: {
      id: value.account.id,
      login: value.account.login,
      name: value.account.name ?? null,
      avatarUrl: value.account.avatarUrl ?? null,
    },
    scopes: value.scopes ?? null,
    source: value.source,
    obtainedAt: value.obtainedAt,
  }
}

/**
 * Credential-store adapter over the DSH credentials service. When the service
 * is absent every operation refuses with a clear error instead of storing the
 * token elsewhere.
 */
export function createGitHubCredentialStore(ctx: Context): GitHubCredentialStore {
  // SAFETY: the credentials service is injected by the plugin composition; the
  // optional read keeps a clear refusal if a custom composition omits it.
  const credentials = (ctx as { credentials?: CredentialProvider }).credentials
  // SAFETY: the literal is a valid `<scope>/<id>` key for the branded type.
  const key = GITHUB_CREDENTIAL_KEY as CredentialKey

  const requireCredentials = (): CredentialProvider => {
    if (credentials === undefined) {
      throw new AppError(
        'github-credential-store-unavailable',
        'Credential storage is unavailable in this profile, so GitHub sign-in is disabled.',
      )
    }

    return credentials
  }

  return {
    async read() {
      return credentialFromRecord(await requireCredentials().readRecord(key))
    },
    async write(record) {
      await requireCredentials().modifyRecord(key, async () => ({
        kind: 'grant',
        payload: record,
      }))
    },
    async delete() {
      await requireCredentials().deleteRecord(key)
    },
  }
}

/** Status-code mapping for GitHub API failures, with operation-specific wording. */
export function translateGitHubApiError(
  error: GitHubApiError,
  options: { readonly notFoundMessage?: string; readonly field?: string | null } = {},
): AppError {
  if (error.code === 'network' || error.code === 'timeout' || error.code === 'invalid-response') {
    return new AppError('github-unavailable', error.message, null, { cause: error })
  }

  if (error.status === 401) {
    return new AppError(
      'github-auth-required',
      'GitHub authorization is invalid or expired. Reconnect GitHub and try again.',
      null,
      { cause: error },
    )
  }

  if (error.status === 429 || error.rateLimited) {
    const wait =
      error.retryAfterSeconds === null
        ? ''
        : ` Try again in ${String(error.retryAfterSeconds)} seconds.`

    return new AppError(
      'github-rate-limited',
      `GitHub rate limited this request.${wait}`,
      null,
      { cause: error },
    )
  }

  if (error.status === 403) {
    return new AppError(
      'github-insufficient-permission',
      'The connected GitHub account does not have permission for this action.',
      null,
      { cause: error },
    )
  }

  if (error.status === 404) {
    return new AppError(
      'github-repo-not-found',
      options.notFoundMessage ?? 'The repository was not found or the account has no access to it.',
      null,
      { cause: error },
    )
  }

  if (error.status === 422) {
    return new AppError(
      'invalid-input',
      error.detail.length > 0 ? error.detail : 'GitHub rejected the request.',
      options.field ?? null,
      { cause: error },
    )
  }

  return new AppError(
    'github-unavailable',
    error.detail.length > 0 ? `GitHub request failed: ${error.detail}` : 'GitHub request failed.',
    null,
    { cause: error },
  )
}

export interface GitHubAuthService {
  status(): Promise<GitHubAuthStatus>
  readCredential(): Promise<GitHubCredential>
  invalidate(): Promise<void>
  startDeviceFlow(): Promise<GitHubDeviceFlowView>
  deviceFlowStatus(flowId: string): Promise<GitHubDeviceFlowView>
  cancelDeviceFlow(flowId: string): Promise<GitHubDeviceFlowView>
  signInWithPat(token: string): Promise<GitHubAuthStatus>
  disconnect(): Promise<GitHubAuthStatus>
  dispose(): void
}

interface DeviceFlowInternal {
  readonly flowId: string
  state: GitHubDeviceFlowState
  readonly userCode: string
  readonly verificationUri: string
  readonly expiresAt: number
  intervalSeconds: number
  deviceCode: string
  message: string | null
  cancelTimer: (() => void) | null
}

export type GitHubSchedule = (run: () => void, ms: number) => () => void

const defaultSchedule: GitHubSchedule = (run, ms) => {
  const timer = setTimeout(run, ms)

  return () => {
    clearTimeout(timer)
  }
}

export interface CreateGitHubAuthOptions {
  readonly api: GitHubApi
  readonly credentials: GitHubCredentialStore
  readonly now?: () => number
  readonly clientId?: string | null
  readonly schedule?: GitHubSchedule
  readonly newFlowId?: () => string
  readonly defaultCloneParent?: string
}

interface AccountResult {
  readonly account: GitHubAccountView
  readonly scopes: readonly string[] | null
}

function scopeList(raw: string | undefined): readonly string[] | null {
  if (raw === undefined) return null

  const scopes = raw
    .split(',')
    .map(scope => scope.trim())
    .filter(scope => scope.length > 0)

  return scopes.length > 0 ? scopes : null
}

function flowView(flow: DeviceFlowInternal): GitHubDeviceFlowView {
  return {
    flowId: flow.flowId,
    state: flow.state,
    userCode: flow.userCode,
    verificationUri: flow.verificationUri,
    expiresAt: flow.expiresAt,
    intervalSeconds: flow.intervalSeconds,
    message: flow.message,
  }
}

export function createGitHubAuthService(options: CreateGitHubAuthOptions): GitHubAuthService {
  const now = options.now ?? Date.now
  const schedule = options.schedule ?? defaultSchedule
  const clientId = options.clientId ?? null
  const defaultCloneParent = options.defaultCloneParent ?? ''
  const flows = new Map<string, DeviceFlowInternal>()
  let flowSequence = 0
  let disposed = false

  const nextFlowId = options.newFlowId ?? (() => `gh-flow-${String((flowSequence += 1))}`)

  const readAccount = async (token: string): Promise<AccountResult> => {
    const response = await options.api.request({
      method: 'GET',
      url: `${GITHUB_API_BASE}/user`,
      token,
    })

    const parsed = apiAccountSchema.safeParse(response.data)

    if (!parsed.success) {
      throw new GitHubApiError('invalid-response', 'GitHub returned an unexpected account payload.')
    }

    const account: GitHubAccountView = {
      id: parsed.data.id,
      login: parsed.data.login,
      name: parsed.data.name ?? null,
      avatarUrl: parsed.data.avatar_url ?? null,
    }

    return { account, scopes: scopeList(response.headers['x-oauth-scopes']) }
  }

  const storeCredential = async (
    token: string,
    tokenType: string,
    source: 'oauth' | 'pat',
    account: AccountResult,
    scopes: readonly string[] | null,
  ): Promise<void> => {
    await options.credentials.write({
      accessToken: token,
      tokenType,
      host: 'github.com',
      account: account.account,
      scopes,
      source,
      obtainedAt: now(),
    })
  }

  const finishFlow = (flow: DeviceFlowInternal, state: GitHubDeviceFlowState, message: string | null): void => {
    flow.cancelTimer?.()
    flow.cancelTimer = null
    flow.deviceCode = ''
    flow.state = state
    flow.message = message
  }

  const schedulePoll = (flow: DeviceFlowInternal): void => {
    if (disposed || flow.state !== 'pending') return

    flow.cancelTimer = schedule(() => {
      flow.cancelTimer = null
      void pollFlow(flow)
    }, Math.max(0, flow.intervalSeconds) * 1000)
  }

  const pollFlow = async (flow: DeviceFlowInternal): Promise<void> => {
    if (flow.state !== 'pending') return

    if (now() >= flow.expiresAt) {
      finishFlow(flow, 'expired', 'The sign-in code expired. Start again.')

      return
    }

    let response: GitHubApiResponse

    try {
      response = await options.api.request({
        method: 'POST',
        url: `${GITHUB_LOGIN_BASE}/login/oauth/access_token`,
        headers: { Accept: 'application/json' },
        form: {
          client_id: clientId ?? '',
          device_code: flow.deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        },
      })
    } catch (error) {
      const detail =
        error instanceof GitHubApiError
          ? error.detail.length > 0
            ? error.detail
            : error.message
          : 'The sign-in request failed.'

      finishFlow(flow, 'failed', `GitHub sign-in failed: ${detail}`)

      return
    }

    const parsedData = tokenResponseSchema.safeParse(response.data)
    const data = parsedData.success ? parsedData.data : {}

    const token = data.access_token

    if (token !== undefined && token.length > 0) {
      try {
        const account = await readAccount(token)

        await storeCredential(
          token,
          data.token_type ?? 'bearer',
          'oauth',
          account,
          data.scope === undefined ? account.scopes : scopeList(data.scope),
        )
        finishFlow(flow, 'authorized', null)
      } catch (error) {
        finishFlow(
          flow,
          'failed',
          error instanceof GitHubApiError
            ? `GitHub sign-in could not be completed: ${error.message}`
            : 'GitHub sign-in could not be completed.',
        )
      }

      return
    }

    const errorCode = data.error ?? 'unknown'

    if (errorCode === 'authorization_pending') {
      schedulePoll(flow)

      return
    }

    if (errorCode === 'slow_down') {
      flow.intervalSeconds += 5
      schedulePoll(flow)

      return
    }

    if (errorCode === 'access_denied') {
      finishFlow(flow, 'denied', 'GitHub sign-in was denied.')

      return
    }

    if (errorCode === 'expired_token') {
      finishFlow(flow, 'expired', 'The sign-in code expired. Start again.')

      return
    }

    finishFlow(flow, 'failed', 'GitHub sign-in failed. Start again.')
  }

  const auth: GitHubAuthService = {
    async status() {
      const credential = await options.credentials.read()

      return {
        signedIn: credential !== null,
        account: credential === null ? null : credential.account,
        source: credential === null ? null : credential.source,
        scopes: credential === null ? null : credential.scopes,
        deviceFlowAvailable: clientId !== null && clientId.length > 0,
        defaultCloneParent,
      }
    },

    async readCredential() {
      const credential = await options.credentials.read()

      if (credential === null) {
        throw new AppError(
          'github-auth-required',
          'Sign in with GitHub before choosing a repository.',
        )
      }

      return credential
    },

    async invalidate() {
      await options.credentials.delete()
    },

    async startDeviceFlow() {
      if (clientId === null || clientId.length === 0) {
        throw new AppError(
          'github-device-flow-unavailable',
          'GitHub device sign-in is not configured for this installation. Use a personal access token instead.',
        )
      }

      for (const existing of flows.values()) {
        if (existing.state === 'pending') finishFlow(existing, 'cancelled', 'Replaced by a new sign-in.')
      }

      let response: GitHubApiResponse

      try {
        response = await options.api.request({
          method: 'POST',
          url: `${GITHUB_LOGIN_BASE}/login/device/code`,
          headers: { Accept: 'application/json' },
          form: { client_id: clientId, scope: DEVICE_SCOPE },
        })
      } catch (error) {
        throw translateGitHubApiError(
          error instanceof GitHubApiError
            ? error
            : new GitHubApiError('network', 'GitHub could not be reached.', { cause: error }),
        )
      }

      const parsed = deviceCodeSchema.safeParse(response.data)

      if (!parsed.success) {
        throw new AppError(
          'github-device-flow-unavailable',
          'GitHub returned an unexpected device-flow response.',
        )
      }

      const flow: DeviceFlowInternal = {
        flowId: nextFlowId(),
        state: 'pending',
        userCode: parsed.data.user_code,
        verificationUri: parsed.data.verification_uri,
        expiresAt: now() + parsed.data.expires_in * 1000,
        intervalSeconds:
          parsed.data.interval !== undefined && parsed.data.interval > 0
            ? parsed.data.interval
            : 5,
        deviceCode: parsed.data.device_code,
        message: null,
        cancelTimer: null,
      }

      flows.set(flow.flowId, flow)
      schedulePoll(flow)

      return flowView(flow)
    },

    async deviceFlowStatus(flowId) {
      const flow = flows.get(flowId)

      if (flow === undefined) {
        throw new AppError('github-flow-not-found', 'That GitHub sign-in request was not found. Start again.')
      }

      if (flow.state === 'pending' && now() >= flow.expiresAt) {
        finishFlow(flow, 'expired', 'The sign-in code expired. Start again.')
      }

      return flowView(flow)
    },

    async cancelDeviceFlow(flowId) {
      const flow = flows.get(flowId)

      if (flow === undefined) {
        throw new AppError('github-flow-not-found', 'That GitHub sign-in request was not found. Start again.')
      }

      if (flow.state === 'pending') finishFlow(flow, 'cancelled', 'GitHub sign-in was cancelled.')

      return flowView(flow)
    },

    async signInWithPat(token) {
      const trimmed = token.trim()

      if (trimmed.length === 0) {
        throw new AppError('invalid-input', 'A personal access token is required.', 'token')
      }

      let account: AccountResult

      try {
        account = await readAccount(trimmed)
      } catch (error) {
        if (error instanceof GitHubApiError && error.status === 401) {
          throw new AppError(
            'github-auth-required',
            'GitHub rejected the personal access token. Check that it is valid and not expired.',
          )
        }

        throw translateGitHubApiError(
          error instanceof GitHubApiError
            ? error
            : new GitHubApiError('network', 'GitHub could not be reached.', { cause: error }),
        )
      }

      try {
        await storeCredential(trimmed, 'pat', 'pat', account, account.scopes)
      } catch (error) {
        if (error instanceof AppError) throw error

        throw new AppError(
          'github-credential-store-unavailable',
          'The GitHub credential could not be saved.',
          null,
          { cause: error },
        )
      }

      return auth.status()
    },

    async disconnect() {
      await options.credentials.delete()

      return auth.status()
    },

    dispose() {
      disposed = true

      for (const flow of flows.values()) {
        flow.cancelTimer?.()
        flow.cancelTimer = null
      }

      flows.clear()
    },
  }

  return auth
}

export interface GitHubTokenUseOptions {
  readonly notFoundMessage?: string
  readonly field?: string | null
}

/**
 * Run one GitHub API operation with the stored token. A 401 deletes the now
 * invalid credential and reports a reconnect error; every other API failure
 * maps to its typed route error.
 */
export async function withGitHubToken<T>(
  auth: GitHubAuthService,
  work: (token: string, credential: GitHubCredential) => Promise<T>,
  options: GitHubTokenUseOptions = {},
): Promise<T> {
  const credential = await auth.readCredential()

  try {
    return await work(credential.accessToken, credential)
  } catch (error) {
    if (error instanceof AppError) throw error

    if (error instanceof GitHubApiError) {
      if (error.status === 401) {
        await auth.invalidate()

        throw new AppError(
          'github-auth-required',
          'GitHub authorization is invalid or expired. Sign in again and retry.',
          null,
          { cause: error },
        )
      }

      throw translateGitHubApiError(error, options)
    }

    throw new AppError(
      'github-unavailable',
      'The GitHub request could not be completed.',
      null,
      { cause: error },
    )
  }
}
