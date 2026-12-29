import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { AppError } from '../src/factory/app/errors.ts'
import {
  createGitHubConnectionStoreFromTable,
  createGitHubConnectionsService,
} from '../src/host/github-connection.ts'
import { createGitCommandRunner } from '../src/host/git-command.ts'

const execFileAsync = promisify(execFile)

async function git(cwd, args) {
  const { stdout } = await execFileAsync('git', args, { cwd, env: { ...process.env } })

  return stdout.trim()
}

async function initRepository(directory) {
  await mkdir(directory, { recursive: true })
  await git(directory, ['init', '-b', 'main'])
  await git(directory, ['-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '--allow-empty', '-m', 'init'])
}

function makeStore() {
  const links = new Map()

  return {
    links,
    async get(workspaceId) {
      return links.get(workspaceId) ?? null
    },
    async put(link) {
      links.set(link.workspaceId, link)
    },
    async delete(workspaceId) {
      links.delete(workspaceId)
    },
  }
}

function makeRepositories() {
  const calls = []

  return {
    calls,
    async get(owner, repo) {
      calls.push({ owner, repo })

      return {
        id: owner === 'alice' && repo === 'demo' ? 42 : 43,
        owner,
        name: repo,
        fullName: `${owner}/${repo}`,
        htmlUrl: `https://github.com/${owner}/${repo}`,
        defaultBranch: 'main',
        private: true,
        archived: false,
        canPush: true,
      }
    },
  }
}

function makeWorkspaces(paths) {
  return {
    async resolve(workspaceId) {
      const path = paths.get(workspaceId)

      return path === undefined ? null : { path }
    },
  }
}

function makeService(options) {
  const realRunner = createGitCommandRunner()
  const gitCalls = []

  const runner = (args, cwd, env) => {
    gitCalls.push({ args: [...args], cwd })

    return realRunner(args, cwd, env)
  }

  let time = 10_000

  const service = createGitHubConnectionsService({
    workspaces: options.workspaces,
    repositories: options.repositories,
    store: options.store,
    runner,
    now: () => {
      time += 1

      return time
    },
  })

  return { service, gitCalls }
}

test('connect does not silently initialize git and initializes only on explicit request', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-conn-init-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const paths = new Map([['ws-1', root]])
  const store = makeStore()
  const repositories = makeRepositories()

  const { service, gitCalls } = makeService({
    workspaces: makeWorkspaces(paths),
    repositories,
    store,
  })

  const initial = await service.view('ws-1')

  assert.equal(initial.git.isRepository, false)
  assert.equal(initial.requiresInit, true)
  assert.equal(initial.link, null)

  await assert.rejects(
    service.connect('ws-1', { owner: 'alice', repo: 'demo' }),
    error => error instanceof AppError && error.code === 'github-not-git-repo',
  )
  assert.equal(store.links.size, 0)

  const connected = await service.connect('ws-1', {
    owner: 'alice',
    repo: 'demo',
    initGit: true,
  })

  assert.equal(connected.git.isRepository, true)
  assert.equal(connected.link.repository.fullName, 'alice/demo')
  assert.equal(
    await git(root, ['remote', 'get-url', 'origin']),
    'https://github.com/alice/demo.git',
  )
  assert.equal(store.links.get('ws-1').repository.id, 42)
  assert.equal(
    gitCalls.some(call => call.args[0] === 'push' || call.args[0] === 'fetch' || call.args[0] === 'pull'),
    false,
  )
})

test('connect adds origin, is idempotent, requires confirmation to replace, and keeps other remotes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-conn-origin-'))

  t.after(() => rm(root, { recursive: true, force: true }))
  await initRepository(root)
  await git(root, ['remote', 'add', 'upstream', 'https://example.com/upstream.git'])

  const store = makeStore()

  const { service } = makeService({
    workspaces: makeWorkspaces(new Map([['ws-1', root]])),
    repositories: makeRepositories(),
    store,
  })

  const first = await service.connect('ws-1', { owner: 'alice', repo: 'demo' })

  assert.equal(first.link.remote.url, 'https://github.com/alice/demo.git')
  assert.equal(await git(root, ['remote', 'get-url', 'origin']), 'https://github.com/alice/demo.git')
  assert.equal(await git(root, ['remote', 'get-url', 'upstream']), 'https://example.com/upstream.git')

  const second = await service.connect('ws-1', { owner: 'alice', repo: 'demo' })

  assert.equal(second.link.createdAt, first.link.createdAt)
  assert.equal(second.link.workspaceId, 'ws-1')

  const conflict = service.connect('ws-1', { owner: 'alice', repo: 'other' })

  await assert.rejects(
    conflict,
    error =>
      error instanceof AppError &&
      error.code === 'github-remote-conflict' &&
      /alice\/demo/.test(error.message) &&
      /alice\/other/.test(error.message),
  )
  assert.equal(await git(root, ['remote', 'get-url', 'origin']), 'https://github.com/alice/demo.git')

  const replaced = await service.connect('ws-1', {
    owner: 'alice',
    repo: 'other',
    replaceRemote: true,
  })

  assert.equal(replaced.link.repository.fullName, 'alice/other')
  assert.equal(await git(root, ['remote', 'get-url', 'origin']), 'https://github.com/alice/other.git')
  assert.equal(await git(root, ['remote', 'get-url', 'upstream']), 'https://example.com/upstream.git')
})

test('nested workspaces operate on the repository root and unlink leaves git untouched', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-conn-nested-'))

  t.after(() => rm(root, { recursive: true, force: true }))
  await initRepository(root)
  const nested = join(root, 'packages', 'app')

  await mkdir(nested, { recursive: true })

  const store = makeStore()

  const { service } = makeService({
    workspaces: makeWorkspaces(new Map([['ws-nested', nested]])),
    repositories: makeRepositories(),
    store,
  })

  const view = await service.view('ws-nested')

  assert.equal(view.git.isRepository, true)
  assert.equal(view.git.nested, true)
  assert.equal(view.git.repositoryRoot, root)
  assert.equal(view.requiresInit, false)

  await service.connect('ws-nested', { owner: 'alice', repo: 'demo' })

  assert.equal(await git(root, ['remote', 'get-url', 'origin']), 'https://github.com/alice/demo.git')

  const unlinked = await service.unlink('ws-nested')

  assert.equal(unlinked.link, null)
  assert.equal(store.links.has('ws-nested'), false)
  assert.equal(await git(root, ['remote', 'get-url', 'origin']), 'https://github.com/alice/demo.git')
})

test('a link for a removed workspace is deleted when read', async () => {
  const store = makeStore()

  store.links.set('gone', {
    workspaceId: 'gone',
    repository: {
      id: 1,
      owner: 'alice',
      repo: 'demo',
      fullName: 'alice/demo',
      htmlUrl: 'https://github.com/alice/demo',
      defaultBranch: 'main',
      private: true,
    },
    remote: { name: 'origin', url: 'https://github.com/alice/demo.git' },
    createdAt: 1,
    updatedAt: 1,
  })

  const { service } = makeService({
    workspaces: makeWorkspaces(new Map()),
    repositories: makeRepositories(),
    store,
  })

  await assert.rejects(
    service.view('gone'),
    error => error instanceof AppError && error.code === 'workspace-not-found',
  )
  assert.equal(store.links.has('gone'), false)
})

test('connection store round-trips records and validates their shape', async () => {
  const table = new Map()

  const store = createGitHubConnectionStoreFromTable({
    get: key => table.get(key),
    entries: () => table.entries(),
    async put(key, value) {
      table.set(key, value)
    },
    async delete(key) {
      return table.delete(key)
    },
  })

  const link = {
    workspaceId: 'ws-1',
    repository: {
      id: 42,
      owner: 'alice',
      repo: 'demo',
      fullName: 'alice/demo',
      htmlUrl: 'https://github.com/alice/demo',
      defaultBranch: 'main',
      private: true,
    },
    remote: { name: 'origin', url: 'https://github.com/alice/demo.git' },
    createdAt: 1,
    updatedAt: 2,
  }

  await store.put(link)
  assert.deepEqual(await store.get('ws-1'), link)
  assert.equal(JSON.stringify(await store.get('ws-1')).includes('token'), false)
  await store.delete('ws-1')
  assert.equal(await store.get('ws-1'), null)
})
