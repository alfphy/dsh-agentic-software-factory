import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { AppError } from '../src/factory/app/errors.ts'
import {
  askpassFilename,
  askpassScript,
  createGitHubCloneService,
  GIT_ASKPASS_TOKEN_ENV,
} from '../src/host/github-clone.ts'
import { createGitCommandRunner } from '../src/host/git-command.ts'

const execFileAsync = promisify(execFile)

async function git(cwd, args) {
  const { stdout } = await execFileAsync('git', args, { cwd, env: { ...process.env } })

  return stdout.trim()
}

async function waitForJob(service, jobId, timeoutMs = 10_000) {
  const started = Date.now()

  for (;;) {
    const job = await service.get(jobId)

    if (job.state !== 'running') return job

    if (Date.now() - started > timeoutMs) throw new Error('clone job did not finish')

    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

async function createBareRepository(root) {
  const source = join(root, 'source')

  await mkdir(source, { recursive: true })
  await git(source, ['init', '-b', 'main'])
  await writeFile(join(source, 'README.md'), '# Demo\n', 'utf8')
  await git(source, ['add', 'README.md'])
  await git(source, [
    '-c',
    'user.email=test@example.com',
    '-c',
    'user.name=Test',
    'commit',
    '-m',
    'init',
  ])

  const bare = join(root, 'demo.git')

  await git(root, ['clone', '--bare', source, bare])

  return bare
}

function repositoryView(overrides = {}) {
  return {
    id: 42,
    owner: 'alice',
    name: 'demo',
    fullName: 'alice/demo',
    htmlUrl: 'https://github.com/alice/demo',
    defaultBranch: 'main',
    private: true,
    archived: false,
    canPush: true,
    ...overrides,
  }
}

function makeService(options) {
  const workspaces = {
    registrations: [],
    async register(path, title) {
      workspaces.registrations.push({ path, title })

      if (options.registerError !== undefined) throw options.registerError

      return { workspaceId: 'ws-cloned', title: title ?? 'demo' }
    },
    async list() {
      return options.workspacePaths ?? []
    },
  }

  const store = new Map()

  const connections = {
    async put(link) {
      store.set(link.workspaceId, link)
    },
  }

  const repositories = {
    async get(owner, repo) {
      return repositoryView({ owner, name: repo, fullName: `${owner}/${repo}` })
    },
  }

  const auth = {
    async readCredential() {
      return { accessToken: 'clone-secret' }
    },
  }

  const service = createGitHubCloneService({
    auth,
    repositories,
    workspaces,
    connections,
    runner: options.runner,
    platform: options.platform ?? process.platform,
    tempRoot: options.tempRoot,
  })

  return { service, workspaces, store }
}

test('askpass helpers carry the token only through the environment', () => {
  const posix = askpassScript('linux')
  const windows = askpassScript('win32')

  assert.equal(askpassFilename('linux'), 'github-askpass.sh')
  assert.equal(askpassFilename('win32'), 'github-askpass.cmd')
  assert.match(posix, /^#!\/bin\/sh/)
  assert.ok(posix.includes(GIT_ASKPASS_TOKEN_ENV))
  assert.ok(windows.includes(GIT_ASKPASS_TOKEN_ENV))
  assert.ok(!windows.includes('clone-secret'))
})

test('a successful clone registers a workspace and links the repository without leaking the token', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-clone-ok-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const bare = await createBareRepository(root)
  const parent = join(root, 'clones')
  const realRunner = createGitCommandRunner()
  const calls = []
  let helperPath = null

  const runner = async (args, cwd, env) => {
    calls.push({ args: [...args], env })

    if (args[0] === 'clone') {
      helperPath = env.GIT_ASKPASS

      const cloned = await realRunner(['clone', '--', bare, args[3]], cwd, env)

      if (cloned.exitCode === 0) {
        await realRunner(['remote', 'set-url', 'origin', args[2]], args[3], env)
      }

      return cloned
    }

    return realRunner(args, cwd, env)
  }

  const { service, workspaces, store } = makeService({
    runner,
    tempRoot: () => root,
  })

  const started = await service.start({
    owner: 'alice',
    repo: 'demo',
    parentDirectory: parent,
    directoryName: 'demo',
  })

  assert.equal(started.state, 'running')

  const job = await waitForJob(service, started.jobId)

  assert.equal(job.state, 'succeeded', job.error ?? '')
  assert.equal(job.workspaceId, 'ws-cloned')
  assert.equal(job.directory, join(parent, 'demo'))
  assert.equal(existsSync(join(parent, 'demo', 'README.md')), true)
  assert.deepEqual(workspaces.registrations, [{ path: join(parent, 'demo'), title: 'demo' }])

  const link = store.get('ws-cloned')

  assert.equal(link.repository.fullName, 'alice/demo')
  assert.equal(link.remote.url, 'https://github.com/alice/demo.git')

  const cloneCall = calls.find(call => call.args[0] === 'clone')

  assert.equal(cloneCall.args[2], 'https://github.com/alice/demo.git')
  assert.equal(cloneCall.args.includes('clone-secret'), false)
  assert.equal(cloneCall.env[GIT_ASKPASS_TOKEN_ENV], 'clone-secret')
  assert.equal(cloneCall.env.GIT_TERMINAL_PROMPT, '0')
  assert.equal(existsSync(helperPath), false, 'the askpass helper is removed after cloning')

  const config = await readFile(join(parent, 'demo', '.git', 'config'), 'utf8')

  assert.ok(config.includes('https://github.com/alice/demo.git'))
  assert.equal(config.includes('clone-secret'), false)
})

test('clone destination validation rejects unsafe, occupied, and overlapping folders', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-clone-dest-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const { service } = makeService({ runner: createGitCommandRunner() })

  await assert.rejects(
    service.start({ owner: 'alice', repo: 'demo', parentDirectory: 'relative/path' }),
    error => error instanceof AppError && error.code === 'invalid-input' && error.field === 'parentDirectory',
  )
  await assert.rejects(
    service.start({
      owner: 'alice',
      repo: 'demo',
      parentDirectory: root,
      directoryName: 'nested/folder',
    }),
    error => error instanceof AppError && error.code === 'invalid-input' && error.field === 'directoryName',
  )

  const occupied = join(root, 'demo')

  await mkdir(occupied, { recursive: true })
  await writeFile(join(occupied, 'keep.txt'), 'keep', 'utf8')

  await assert.rejects(
    service.start({ owner: 'alice', repo: 'demo', parentDirectory: root }),
    error => error instanceof AppError && error.code === 'github-clone-destination-exists',
  )

  const overlapping = makeService({
    runner: createGitCommandRunner(),
    workspacePaths: [{ path: root }],
  })

  await assert.rejects(
    overlapping.service.start({ owner: 'alice', repo: 'demo', parentDirectory: root }),
    error => error instanceof AppError && error.code === 'invalid-input',
  )
})

test('a failed clone removes only the destination this operation created', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-clone-fail-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const failingRunner = async () => ({ exitCode: 1, stdout: '', stderr: 'fatal: cannot clone' })
  const parent = join(root, 'clones')
  const { service, store } = makeService({ runner: failingRunner, tempRoot: () => root })

  const failed = await service.start({
    owner: 'alice',
    repo: 'demo',
    parentDirectory: parent,
    directoryName: 'demo',
  })

  const job = await waitForJob(service, failed.jobId)

  assert.equal(job.state, 'failed')
  assert.match(job.error, /could not be cloned/)
  assert.equal(existsSync(join(parent, 'demo')), false)
  assert.equal(store.size, 0)

  const existingEmpty = join(root, 'empty', 'demo')

  await mkdir(existingEmpty, { recursive: true })

  const second = await service.start({
    owner: 'alice',
    repo: 'demo',
    parentDirectory: join(root, 'empty'),
    directoryName: 'demo',
  })

  const secondJob = await waitForJob(service, second.jobId)

  assert.equal(secondJob.state, 'failed')
  assert.equal(existsSync(existingEmpty), true)
})

test('a clone whose workspace registration fails stays on disk and reports its path', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-clone-register-'))

  t.after(() => rm(root, { recursive: true, force: true }))

  const bare = await createBareRepository(root)
  const parent = join(root, 'clones')
  const realRunner = createGitCommandRunner()

  const runner = async (args, cwd, env) => {
    if (args[0] === 'clone') return realRunner(['clone', '--', bare, args[3]], cwd, env)

    return realRunner(args, cwd, env)
  }

  const { service, store } = makeService({
    runner,
    tempRoot: () => root,
    registerError: new Error('registry unavailable'),
  })

  const started = await service.start({
    owner: 'alice',
    repo: 'demo',
    parentDirectory: parent,
    directoryName: 'demo',
  })

  const job = await waitForJob(service, started.jobId)

  assert.equal(job.state, 'failed')
  assert.match(job.error, /cloned to/)
  assert.match(job.error, /registry unavailable/)
  assert.match(job.error, /clones\/demo/)
  assert.equal(existsSync(join(parent, 'demo', 'README.md')), true)
  assert.equal(store.size, 0)
})

test('disposing the clone service marks unfinished jobs interrupted', async t => {
  const root = await mkdtemp(join(tmpdir(), 'sf-clone-interrupt-'))

  t.after(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const never = new Promise(() => {})

  const { service } = makeService({
    runner: async () => never,
    tempRoot: () => root,
  })

  const started = await service.start({
    owner: 'alice',
    repo: 'demo',
    parentDirectory: join(root, 'clones'),
  })

  service.dispose()

  const job = await service.get(started.jobId)

  assert.equal(job.state, 'interrupted')
  assert.match(job.error, /host stopped/)
})

test('a clone job id unknown after a host restart is reported interrupted', async () => {
  const { service } = makeService({ runner: createGitCommandRunner() })
  const job = await service.get('clone-from-a-previous-host')

  assert.equal(job.state, 'interrupted')
  assert.match(job.error, /host stopped/)
})
