/**
 * GitHub repository listing, lookup, and personal-repository creation.
 *
 * Only the fields the UI needs cross this boundary; pagination follows the
 * GitHub Link header and is loaded only when the user asks for more.
 */
import { z } from 'zod'
import { AppError } from '../factory/app/errors.ts'
import type {
  GitHubCreateRepositoryInput,
  GitHubRepositoryPage,
  GitHubRepositoryView,
} from '../factory/app/github.ts'
import { GITHUB_API_BASE } from './github-api.ts'
import type { GitHubApi, GitHubJson } from './github-api.ts'
import type { GitHubAuthService } from './github-auth.ts'
import { withGitHubToken } from './github-auth.ts'

const OWNER_OR_REPO_PATTERN = /^[A-Za-z0-9_.-]+$/
const REPOSITORIES_PER_PAGE = 100

const repositorySchema = z.object({
  id: z.number(),
  name: z.string(),
  full_name: z.string(),
  owner: z.object({ login: z.string() }),
  private: z.boolean(),
  default_branch: z.string().nullable().optional(),
  html_url: z.string(),
  archived: z.boolean().optional(),
  permissions: z
    .object({
      push: z.boolean().optional(),
      admin: z.boolean().optional(),
      maintain: z.boolean().optional(),
    })
    .optional(),
})

function mapRepository(raw: z.infer<typeof repositorySchema>): GitHubRepositoryView {
  const canPush = raw.permissions?.push === true || raw.permissions?.admin === true || raw.permissions?.maintain === true

  return {
    id: raw.id,
    owner: raw.owner.login,
    name: raw.name,
    fullName: raw.full_name,
    htmlUrl: raw.html_url,
    defaultBranch: raw.default_branch ?? 'main',
    private: raw.private,
    archived: raw.archived === true,
    canPush,
  }
}

function parseRepository(data: GitHubJson): GitHubRepositoryView {
  const parsed = repositorySchema.safeParse(data)

  if (!parsed.success) {
    throw new AppError('github-unavailable', 'GitHub returned an unexpected repository payload.')
  }

  return mapRepository(parsed.data)
}

export function validateRepositoryIdentifier(value: string, field: string): string {
  const trimmed = value.trim()

  if (trimmed.length === 0 || !OWNER_OR_REPO_PATTERN.test(trimmed) || trimmed.includes('..')) {
    throw new AppError('invalid-input', `${field} is not a valid GitHub repository name.`, field)
  }

  return trimmed
}

export interface GitHubRepositoriesService {
  list(page: number): Promise<GitHubRepositoryPage>
  get(owner: string, repo: string): Promise<GitHubRepositoryView>
  create(input: GitHubCreateRepositoryInput): Promise<GitHubRepositoryView>
}

export interface CreateGitHubRepositoriesOptions {
  readonly api: GitHubApi
  readonly auth: GitHubAuthService
}

interface CreateRepositoryBody {
  name: string
  private: boolean
  auto_init: false
  description?: string
}

export function createGitHubRepositoriesService(
  options: CreateGitHubRepositoriesOptions,
): GitHubRepositoriesService {
  const { api, auth } = options

  return {
    async list(page) {
      if (!Number.isInteger(page) || page < 1) {
        throw new AppError('invalid-input', 'page must be a positive integer.', 'page')
      }

      const url =
        `${GITHUB_API_BASE}/user/repos?affiliation=owner,collaborator,organization_member` +
        `&sort=updated&per_page=${String(REPOSITORIES_PER_PAGE)}&page=${String(page)}`

      return withGitHubToken(auth, async token => {
        const response = await api.request({ method: 'GET', url, token })
        const raw = z.array(repositorySchema).safeParse(response.data)

        if (!raw.success) {
          throw new AppError('github-unavailable', 'GitHub returned an unexpected repository list.')
        }

        return {
          repositories: raw.data.map(mapRepository),
          page,
          hasMore: response.linkNext !== null,
        }
      })
    },

    async get(owner, repo) {
      const safeOwner = validateRepositoryIdentifier(owner, 'owner')
      const safeRepo = validateRepositoryIdentifier(repo, 'repo')

      return withGitHubToken(
        auth,
        async token => {
          const response = await api.request({
            method: 'GET',
            url: `${GITHUB_API_BASE}/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}`,
            token,
          })

          return parseRepository(response.data)
        },
        { notFoundMessage: 'The repository was not found or the account has no access to it.' },
      )
    },

    async create(input) {
      const name = input.name.trim()

      if (name.length === 0) {
        throw new AppError('invalid-input', 'Repository name is required.', 'name')
      }

      const description = input.description?.trim() ?? ''

      const body: CreateRepositoryBody = {
        name,
        private: input.private,
        auto_init: false,
      }

      if (description.length > 0) body.description = description

      return withGitHubToken(
        auth,
        async token => {
          const response = await api.request({
            method: 'POST',
            url: `${GITHUB_API_BASE}/user/repos`,
            token,
            body,
          })

          return parseRepository(response.data)
        },
        { field: 'name' },
      )
    },
  }
}
