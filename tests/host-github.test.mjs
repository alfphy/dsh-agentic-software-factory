import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGitHubAdapter,
  parseGitHubRemote,
  redactGitHubDiagnostic,
} from '../src/host/github.ts'

function ok(stdout = '', stderr = '') {
  return { exitCode: 0, stdout, stderr }
}

function fail(exitCode = 1, stderr = '', stdout = '') {
  return { exitCode, stdout, stderr }
}

function makeRunner(handler) {
  const calls = []

  return {
    calls,
    runner: async (program, args, cwd) => {
      calls.push({ program, args: [...args], cwd })

      return handler(program, args, cwd)
    },
  }
}

function availabilityRunner(overrides = {}) {
  return makeRunner((program, args) => {
    if (program === 'git' && args[0] === 'rev-parse') return ok('/repo\n')

    if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url') {
      return ok('git@github.com:acme/demo.git\n')
    }

    if (program === 'git' && args[0] === 'remote') return ok('origin\n')

    if (program === 'git' && args[0] === 'symbolic-ref') return ok('main\n')

    if (program === 'git' && args[0] === 'for-each-ref') {
      return args[2] === 'refs/heads' ? ok('main\nfeature\n') : ok('origin/main\norigin/release\n')
    }

    if (program === 'gh' && args[0] === '--version') {
      return overrides.ghMissing ? fail(1) : ok('gh version 2.60.0 (2025-01-01)\n')
    }

    if (program === 'gh' && args[0] === 'auth') {
      return overrides.unauthenticated
        ? fail(1, 'You are not logged into any GitHub hosts.')
        : ok('github.com\n  ✓ Logged in to github.com account alice (keyring)\n')
    }

    throw new Error(`unexpected ${program} ${args.join(' ')}`)
  })
}

test('parseGitHubRemote accepts https, ssh, and scp-style remotes', () => {
  assert.deepEqual(parseGitHubRemote('https://github.com/acme/demo.git'), {
    host: 'github.com',
    owner: 'acme',
    repo: 'demo',
    url: 'https://github.com/acme/demo.git',
  })
  assert.equal(parseGitHubRemote('git@github.com:acme/demo.git')?.owner, 'acme')
  assert.equal(parseGitHubRemote('git@github.com:acme/demo.git')?.repo, 'demo')
  assert.equal(parseGitHubRemote('ssh://git@github.com/acme/demo.git')?.repo, 'demo')
  assert.equal(parseGitHubRemote('https://ghe.example/acme/demo')?.host, 'ghe.example')
  assert.equal(parseGitHubRemote('/local/path/repo'), null)
  assert.equal(parseGitHubRemote('file:///tmp/repo'), null)
})

test('availability reports gh auth, account, remote, current branch, and branches', async () => {
  const { runner } = availabilityRunner()
  const adapter = createGitHubAdapter({ runner })
  const availability = await adapter.availability('/workspace')

  assert.equal(availability.gh.installed, true)
  assert.equal(availability.gh.authenticated, true)
  assert.equal(availability.gh.account, 'alice')
  assert.equal(availability.gh.host, 'github.com')
  assert.deepEqual(availability.repository, {
    remote: 'origin',
    owner: 'acme',
    repo: 'demo',
    url: 'git@github.com:acme/demo.git',
  })
  assert.equal(availability.branch, 'main')
  assert.deepEqual(availability.branches, ['feature', 'main', 'release'])
})

test('availability reports missing gh and missing auth with actionable messages', async () => {
  const missing = createGitHubAdapter({ runner: availabilityRunner({ ghMissing: true }).runner })
  const missingState = await missing.availability('/workspace')

  assert.equal(missingState.gh.installed, false)
  assert.match(missingState.gh.message, /not installed/)

  const unauthenticated = createGitHubAdapter({
    runner: availabilityRunner({ unauthenticated: true }).runner,
  })

  const unauthenticatedState = await unauthenticated.availability('/workspace')

  assert.equal(unauthenticatedState.gh.installed, true)
  assert.equal(unauthenticatedState.gh.authenticated, false)
  assert.match(unauthenticatedState.gh.message, /not authenticated/)
})

test('deliver pushes the branch without force and creates a pull request', async () => {
  const { calls, runner } = makeRunner((program, args) => {
    if (program === 'git' && args[0] === 'rev-parse') return ok('/repo\n')

    if (program === 'git' && args[0] === 'remote' && args.length === 1) return ok('origin\n')

    if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url') {
      return ok('https://github.com/acme/demo.git\n')
    }

    if (program === 'git' && args[0] === 'push') return ok()

    if (program === 'gh' && args[0] === 'pr' && args[1] === 'list') return ok('[]')

    if (program === 'gh' && args[0] === 'pr' && args[1] === 'create') {
      return ok('https://github.com/acme/demo/pull/12\n')
    }

    throw new Error(`unexpected ${program} ${args.join(' ')}`)
  })

  const adapter = createGitHubAdapter({ runner, now: () => 99 })

  const outcome = await adapter.deliver({
    workspacePath: '/workspace',
    repositoryRoot: '/repo',
    runId: 'run-1',
    branch: 'factory/run-1',
    baseBranch: 'main',
    remote: 'origin',
    title: 'Add feature',
    body: '## Summary\n\nBody',
    draft: true,
    pullRequest: null,
  })

  assert.equal(outcome.status, 'succeeded')
  assert.equal(outcome.pullRequest.number, 12)
  assert.equal(outcome.pullRequest.url, 'https://github.com/acme/demo/pull/12')

  const push = calls.find(call => call.program === 'git' && call.args[0] === 'push')

  assert.deepEqual(push.args, [
    'push',
    'origin',
    'refs/heads/factory/run-1:refs/heads/factory/run-1',
  ])
  assert.equal(push.args.includes('--force'), false)

  const create = calls.find(call => call.program === 'gh' && call.args[1] === 'create')

  assert.ok(create.args.includes('--draft'))
  assert.ok(create.args.includes('--head'))
  assert.ok(create.args.includes('factory/run-1'))
})

test('deliver updates an existing pull request instead of creating a duplicate', async () => {
  const { calls, runner } = makeRunner((program, args) => {
    if (program === 'git' && args[0] === 'rev-parse') return ok('/repo\n')

    if (program === 'git' && args[0] === 'remote' && args.length === 1) return ok('origin\n')

    if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url') {
      return ok('https://github.com/acme/demo.git\n')
    }

    if (program === 'git' && args[0] === 'push') return ok()

    if (program === 'gh' && args[0] === 'pr' && args[1] === 'list') {
      return ok(
        JSON.stringify([
          {
            number: 4,
            url: 'https://github.com/acme/demo/pull/4',
            state: 'OPEN',
            baseRefName: 'main',
            headRefName: 'factory/run-1',
          },
        ]),
      )
    }

    if (program === 'gh' && args[0] === 'pr' && args[1] === 'edit') return ok()

    throw new Error(`unexpected ${program} ${args.join(' ')}`)
  })

  const adapter = createGitHubAdapter({ runner, now: () => 99 })

  const outcome = await adapter.deliver({
    workspacePath: '/workspace',
    repositoryRoot: '/repo',
    runId: 'run-1',
    branch: 'factory/run-1',
    baseBranch: 'main',
    remote: 'origin',
    title: 'Add feature',
    body: 'Body',
    draft: false,
    pullRequest: null,
  })

  assert.equal(outcome.status, 'succeeded')
  assert.equal(outcome.pullRequest.number, 4)
  assert.equal(calls.some(call => call.program === 'gh' && call.args[1] === 'create'), false)
  assert.equal(calls.some(call => call.program === 'gh' && call.args[1] === 'edit'), true)
})

test('delivery failures are typed and redact URL credentials', async () => {
  const { runner } = makeRunner((program, args) => {
    if (program === 'git' && args[0] === 'rev-parse') return ok('/repo\n')

    if (program === 'git' && args[0] === 'remote' && args.length === 1) return ok('origin\n')

    if (program === 'git' && args[0] === 'remote' && args[1] === 'get-url') {
      return ok('https://github.com/acme/demo.git\n')
    }

    if (program === 'git' && args[0] === 'push') {
      return fail(1, 'fatal: https://alice:secret-token@github.com/acme/demo.git denied')
    }

    throw new Error(`unexpected ${program} ${args.join(' ')}`)
  })

  const adapter = createGitHubAdapter({ runner })

  const outcome = await adapter.deliver({
    workspacePath: '/workspace',
    repositoryRoot: '/repo',
    runId: 'run-1',
    branch: 'factory/run-1',
    baseBranch: 'main',
    remote: 'origin',
    title: 'Add feature',
    body: 'Body',
    draft: false,
    pullRequest: null,
  })

  assert.equal(outcome.status, 'failed')
  assert.match(outcome.message, /could not be pushed/)
  assert.equal(outcome.message.includes('secret-token'), false)
  assert.equal(outcome.message.includes('[redacted]@'), true)
  assert.equal(redactGitHubDiagnostic('https://x:y@host').includes('x:y@'), false)
})
