import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completedFor,
  createSetup,
  planBrief,
  startRequest,
} from './support/factory-test-kit.mjs'
import { LIGHT_TEMPLATE_V4 } from '../src/factory/workflow/index.ts'

function role(id, name, preset, capability) {
  return {
    id,
    name,
    description: `${name} role`,
    preset,
    instructions: `You are the ${name}.`,
    capability,
  }
}

function task(id, overrides = {}) {
  return {
    id,
    title: `Task ${id}`,
    description: `Implement ${id}`,
    dependsOn: [],
    writeScope: ['src/core/**'],
    acceptance: [`${id} is implemented`],
    checks: [],
    role: 'core',
    ...overrides,
  }
}

const SINGLE_TASK_GRAPH = {
  tasks: [task('t1')],
  roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
}

function planResultFor(input, plan) {
  const properties = input.outputSchema.properties

  return {
    stopReason: 'completed',
    structured: {
      runId: properties.runId.const,
      stageId: properties.stageId.const,
      attemptId: properties.attemptId.const,
      producerStatus: 'completed',
      summary: 'Plan graph ready.',
      outputs: [{ name: 'plan.md', content: '# Plan\n\nThe task graph is ready.' }],
      plan,
    },
  }
}

function singleTaskHandler() {
  return input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, SINGLE_TASK_GRAPH) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }
}

function createGitHubSetup() {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']

  return setup
}

test('a GitHub PR run pushes and opens a PR instead of publishing locally', async () => {
  const setup = createGitHubSetup()

  const started = await setup.engine.start(
    startRequest({
      templateId: 'light',
      approvalMode: 'auto',
      prompt: 'Build the feature.',
      title: 'Add the feature',
      delivery: { mode: 'github-pr', baseBranch: 'main', draft: true },
    }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.delivery.mode, 'github-pr')
  assert.equal(record.delivery.draft, true)
  assert.equal(record.delivery.baseBranch, 'main')
  assert.equal(record.delivery.remote, 'origin')
  assert.equal(record.github.delivery.status, 'succeeded')
  assert.equal(record.github.pullRequest.number, 3)

  assert.equal(setup.worktree.published.length, 0, 'PR mode does not fast-forward the local branch')
  assert.equal(setup.github.deliverCalls.length, 1)

  const delivered = setup.github.deliverCalls[0]

  assert.equal(delivered.title, 'Add the feature')
  assert.equal(delivered.branch, record.worktree.branch)
  assert.equal(delivered.baseBranch, 'main')
  assert.equal(delivered.remote, 'origin')
  assert.equal(delivered.draft, true)
  assert.match(delivered.body, /## Accepted artifacts/)
  assert.match(delivered.body, /implementation\.md/)
  assert.doesNotMatch(delivered.body, /Closes #/)
})

test('a delivery failure leaves the code run completed and a retry can succeed', async () => {
  const setup = createGitHubSetup()

  setup.github.deliverHandler = () => ({
    status: 'failed',
    message: 'network down',
    pullRequest: null,
  })

  const started = await setup.engine.start(
    startRequest({
      templateId: 'light',
      approvalMode: 'auto',
      prompt: 'Build the feature.',
      delivery: { mode: 'github-pr' },
    }),
  )

  await setup.engine.whenIdle()

  const failed = await setup.engine.get(started.id)

  assert.equal(failed.state, 'completed')
  assert.equal(failed.github.delivery.status, 'failed')
  assert.match(failed.github.delivery.message, /network down/)
  assert.equal(failed.github.pullRequest, null)

  setup.github.deliverHandler = null

  const retried = await setup.engine.retryDelivery(started.id)

  assert.equal(retried.state, 'completed')
  assert.equal(retried.github.delivery.status, 'succeeded')
  assert.equal(retried.github.pullRequest.number, 3)
  assert.equal(setup.github.deliverCalls.length, 2)
})

test('GitHub PR delivery refuses a dirty start before creating any worktree', async () => {
  const setup = createGitHubSetup()

  setup.worktree.inspectResult = {
    isRepository: true,
    clean: false,
    headCommit: 'base-commit-0',
    repositoryRoot: '/workspace/ws-1',
  }

  await assert.rejects(
    setup.engine.start(
      startRequest({
        templateId: 'light',
        approvalMode: 'auto',
        prompt: 'Build it.',
        delivery: { mode: 'github-pr' },
      }),
    ),
    error => error.code === 'github-preflight' && /clean git workspace/.test(error.message),
  )
  assert.equal(setup.worktree.created.length, 0)
  assert.equal(setup.store.createCalls, 0)
})

test('a legacy githubIssue input is ignored: no issue fetch, no prompt section', async () => {
  const setup = createGitHubSetup()

  const started = await setup.engine.start(
    startRequest({
      templateId: 'light',
      approvalMode: 'auto',
      prompt: 'Build it.',
      githubIssue: 'acme/demo#7',
    }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)
  const briefStart = setup.agent.starts.find(start => start.stageId === 'brief')

  assert.equal(record.state, 'completed')
  assert.equal(record.github, undefined)
  assert.doesNotMatch(briefStart.prompt, /GitHub issue context/)
})

test('local delivery stays the default and non-GitHub runs cannot retry delivery', async () => {
  const setup = createGitHubSetup()

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.equal(record.delivery, undefined)
  assert.equal(setup.worktree.published.length, 1)
  assert.equal(setup.github.deliverCalls.length, 0)

  await assert.rejects(
    setup.engine.retryDelivery(started.id),
    error => error.code === 'invalid-input',
  )
})
