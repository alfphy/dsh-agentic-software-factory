/**
 * Minimal GitHub REST / OAuth HTTP client.
 *
 * No dependency beyond the platform `fetch`. Every request carries a timeout
 * and reads a bounded body; tokens are only placed in the Authorization header
 * of GitHub API calls and are redacted from all diagnostics. Errors are typed
 * so callers can tell rate limits, authorization faults, not-found, and
 * transport failures apart without parsing text.
 */
import { redactGitHubDiagnostic } from './github.ts'
import { z } from 'zod'

/** JSON value as decoded from a GitHub response body. */
export type GitHubJson =
  | string
  | number
  | boolean
  | null
  | readonly GitHubJson[]
  | { readonly [key: string]: GitHubJson }

export type GitHubApiErrorCode = 'network' | 'timeout' | 'invalid-response' | 'http'

export interface GitHubApiErrorOptions {
  readonly status?: number | null
  readonly rateLimited?: boolean
  readonly retryAfterSeconds?: number | null
  readonly detail?: string
  readonly cause?: unknown
}

export class GitHubApiError extends Error {
  readonly code: GitHubApiErrorCode
  readonly status: number | null
  readonly rateLimited: boolean
  readonly retryAfterSeconds: number | null
  readonly detail: string

  constructor(code: GitHubApiErrorCode, message: string, options: GitHubApiErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.name = 'GitHubApiError'
    this.code = code
    this.status = options.status ?? null
    this.rateLimited = options.rateLimited === true
    this.retryAfterSeconds = options.retryAfterSeconds ?? null
    this.detail = options.detail ?? ''
  }
}

export interface GitHubApiRequest {
  readonly method: 'GET' | 'POST'
  readonly url: string
  readonly token?: string | null
  readonly body?: unknown
  readonly form?: Record<string, string>
  readonly headers?: Record<string, string>
}

export interface GitHubApiResponse {
  readonly status: number
  readonly data: GitHubJson
  readonly headers: Readonly<Record<string, string>>
  readonly linkNext: string | null
}

export interface GitHubApi {
  request(request: GitHubApiRequest): Promise<GitHubApiResponse>
}

export type GitHubFetch = (input: string, init: RequestInit) => Promise<Response>

export interface CreateGitHubApiOptions {
  readonly fetch?: GitHubFetch
  readonly timeoutMs?: number
  readonly maxBodyBytes?: number
}

const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024
const API_VERSION = '2022-11-28'

function parseLinkNext(link: string | null): string | null {
  if (link === null) return null

  for (const part of link.split(',')) {
    const match = /<([^>]+)>\s*;\s*rel="next"/.exec(part)

    if (match !== null) return match[1] ?? null
  }

  return null
}

function headerRecord(headers: Headers) {
  const entries: [string, string][] = []

  headers.forEach((value, key) => {
    entries.push([key.toLowerCase(), value])
  })

  return Object.fromEntries(entries)
}

function retryAfterSeconds(headers: Record<string, string>): number | null {
  const raw = headers['retry-after']

  if (raw === undefined) return null

  const seconds = Number(raw)

  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

function isRateLimited(status: number, headers: Record<string, string>): boolean {
  if (status === 429) return true

  if (status !== 403) return false

  return headers['x-ratelimit-remaining'] === '0' || headers['retry-after'] !== undefined
}

const messageSchema = z.object({ message: z.string() })

function detailFromData(data: GitHubJson): string {
  const parsed = messageSchema.safeParse(data)

  return parsed.success ? redactGitHubDiagnostic(parsed.data.message) : ''
}

/** Build the live HTTP client. The default fetch is resolved per request. */
export function createGitHubApi(options: CreateGitHubApiOptions = {}): GitHubApi {
  const fetchImpl: GitHubFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES

  return {
    async request(request): Promise<GitHubApiResponse> {
      const headers = new Headers({
        Accept: 'application/vnd.github+json',
        'User-Agent': 'dsh-agentic-software-factory',
        'X-GitHub-Api-Version': API_VERSION,
      })

      for (const [name, value] of Object.entries(request.headers ?? {})) headers.set(name, value)

      const init: RequestInit = { method: request.method, headers }

      if (request.token !== undefined && request.token !== null && request.token.length > 0) {
        headers.set('Authorization', `Bearer ${request.token}`)
      }

      if (request.form !== undefined) {
        headers.set('Content-Type', 'application/x-www-form-urlencoded')
        init.body = new URLSearchParams(request.form).toString()
      } else if (request.body !== undefined) {
        // Device-flow endpoints expect JSON bodies when asked with Accept json.
        headers.set('Content-Type', 'application/json')
        init.body = JSON.stringify(request.body)
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      init.signal = controller.signal

      let response: Response
      let text: string

      try {
        response = await fetchImpl(request.url, init)
        text = await response.text()
      } catch (error) {
        if (controller.signal.aborted) {
          throw new GitHubApiError('timeout', 'GitHub did not answer in time.', { cause: error })
        }

        throw new GitHubApiError('network', 'GitHub could not be reached.', { cause: error })
      } finally {
        clearTimeout(timer)
      }

      if (text.length > maxBodyBytes) {
        throw new GitHubApiError('invalid-response', 'GitHub returned an oversized response.', {
          status: response.status,
        })
      }

      let data: GitHubJson = null

      if (text.trim().length > 0) {
        try {
          // SAFETY: JSON.parse only yields JSON values, which `GitHubJson` models.
          data = JSON.parse(text) as GitHubJson
        } catch (error) {
          throw new GitHubApiError('invalid-response', 'GitHub returned invalid JSON.', {
            status: response.status,
            cause: error,
          })
        }
      }

      const headersRecord = headerRecord(response.headers)
      const linkNext = parseLinkNext(response.headers.get('link'))

      if (!response.ok) {
        const detail = detailFromData(data)
        const rateLimited = isRateLimited(response.status, headersRecord)

        throw new GitHubApiError(
          'http',
          detail.length > 0 ? detail : `GitHub returned HTTP ${response.status}.`,
          {
            status: response.status,
            rateLimited,
            retryAfterSeconds: retryAfterSeconds(headersRecord),
            detail,
          },
        )
      }

      return { status: response.status, data, headers: headersRecord, linkNext }
    },
  }
}

export const GITHUB_API_BASE = 'https://api.github.com'
export const GITHUB_LOGIN_BASE = 'https://github.com'
