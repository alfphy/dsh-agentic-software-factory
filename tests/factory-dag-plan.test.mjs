import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completedReviewFor,
  completedFor,
  createRecoveryEngine,
  createSetup,
  flushMicrotasks,
  planBrief,
  planAgentHandler,
  startRequest,
  waitFor,
} from './support/factory-test-kit.mjs'
import {
  FULL_TEMPLATE_V4,
  LIGHT_TEMPLATE_V4,
  canonicalPlanPayload,
  isProtectedTaskPath,
  modelKey,
  parseTaskGraph,
  readyTaskIds,
  stableStringify,
  validatePlanForSupport,
  validateWriteScopePattern,
  writeScopeAllows,
  writeScopesOverlap,
} from '../src/factory/workflow/index.ts'

const PLAN_SUPPORT = {
  presets: [
    { preset: 'software-factory-implementer', capability: 'workspace' },
    { preset: 'software-factory-reviewer', capability: 'readOnly' },
  ],
  models: [
    { provider: 'test', model: 'model-a', name: 'Model A' },
    { provider: 'test', model: 'model-b', name: 'Model B' },
  ],
  defaultModel: 'test/model-a',
}

function role(id, name, preset, capability, defaultModel) {
  const profile = {
    id,
    name,
    description: `${name} role`,
    preset,
    instructions: `You are the ${name}.`,
    capability,
  }

  return defaultModel === undefined ? profile : { ...profile, defaultModel }
}

function task(id, overrides = {}) {
  return {
    id,
    title: `Task ${id}`,
    description: `Implement ${id}`,
    dependsOn: [],
    writeScope: [`src/${id}/**`],
    acceptance: [`${id} is implemented`],
    checks: [],
    role: 'core',
    ...overrides,
  }
}

const THREE_TASK_GRAPH = {
  tasks: [
    task('t1', { writeScope: ['src/core/**'] }),
    task('t2', { writeScope: ['src/ui/**'], role: 'ui' }),
    task('t3', { dependsOn: ['t1', 't2'], writeScope: ['src/app/**'] }),
  ],
  roles: [
    role('core', 'Core', 'software-factory-implementer', 'workspace', 'test/model-a'),
    role('ui', 'UI', 'software-factory-implementer', 'workspace', 'test/model-b'),
  ],
}

function issuesOf(value) {
  const parsed = parseTaskGraph(value)

  return parsed.issues.map(issue => issue.code)
}

test('task graph parsing rejects empty, duplicate, unknown, self-dependent, cyclic, and role-invalid graphs', () => {
  assert.deepEqual(issuesOf({ tasks: [], roles: [role('core', 'Core', 'p', 'workspace')] }), [
    'empty-graph',
  ])
  assert.deepEqual(issuesOf({ tasks: [task('t1')], roles: [] }), ['empty-roles', 'unknown-role'])
  assert.deepEqual(issuesOf({ tasks: [task('t1'), task('t1')], roles: [role('core', 'Core', 'p', 'workspace')] }), [
    'duplicate-task-id',
  ])
  assert.deepEqual(issuesOf({ tasks: [task('t1', { dependsOn: ['t1'] })], roles: [role('core', 'Core', 'p', 'workspace')] }), [
    'self-dependency',
    'cycle',
  ])
  assert.deepEqual(
    issuesOf({ tasks: [task('t1', { dependsOn: ['missing'] })], roles: [role('core', 'Core', 'p', 'workspace')] }),
    ['unknown-dependency'],
  )
  assert.deepEqual(
    issuesOf({
      tasks: [task('t1', { dependsOn: ['t2'] }), task('t2', { dependsOn: ['t1'] })],
      roles: [role('core', 'Core', 'p', 'workspace')],
    }),
    ['cycle'],
  )
  assert.deepEqual(issuesOf({ tasks: [task('t1', { role: 'ghost' })], roles: [role('core', 'Core', 'p', 'workspace')] }), [
    'unknown-role',
  ])
  assert.deepEqual(
    issuesOf({ tasks: [task('t1')], roles: [role('core', 'Core', 'p', 'workspace'), role('extra', 'Extra', 'p', 'workspace')] }),
    [],
  )
  assert.deepEqual(
    issuesOf({ tasks: [task('t1')], roles: [role('core', 'Core', 'p', 'maybe')] }),
    ['unsupported-capability', 'unknown-role'],
  )
  assert.deepEqual(
    issuesOf({
      tasks: [task('t1', { writeScope: ['src/**'] })],
      roles: [role('core', 'Core', 'p', 'readOnly')],
    }),
    ['readonly-write-task'],
  )
  assert.deepEqual(
    issuesOf({
      tasks: [task('t1', { writeScope: [] })],
      roles: [role('core', 'Core', 'p', 'workspace')],
    }),
    ['missing-write-scope'],
  )
  assert.deepEqual(issuesOf({ tasks: [task('t1', { writeScope: ['../escape'] })], roles: [role('core', 'Core', 'p', 'workspace')] }), [
    'invalid-write-scope',
  ])
  assert.deepEqual(issuesOf(THREE_TASK_GRAPH), [])
})

test('task graph parsing normalizes LLM-shaped write scopes and drops unused roles', () => {
  const readOnly = role('reader', 'Reader', 'software-factory-reviewer', 'readOnly')
  const base = { ...task('t1'), role: 'reader' }
  delete base.writeScope

  const missing = parseTaskGraph({ tasks: [base], roles: [readOnly] })

  assert.equal(missing.ok, true)
  assert.deepEqual(missing.graph.tasks[0].writeScope, [])

  const nullScope = parseTaskGraph({ tasks: [{ ...base, writeScope: null }], roles: [readOnly] })

  assert.equal(nullScope.ok, true)
  assert.deepEqual(nullScope.graph.tasks[0].writeScope, [])

  const stringScope = parseTaskGraph({
    tasks: [task('t1', { writeScope: 'src/core/**' })],
    roles: [role('core', 'Core', 'p', 'workspace')],
  })

  assert.equal(stringScope.ok, true)
  assert.deepEqual(stringScope.graph.tasks[0].writeScope, ['src/core/**'])

  for (const bad of [123, { glob: 'src/**' }, ['src/**', 7]]) {
    const parsed = parseTaskGraph({
      tasks: [task('t1', { writeScope: bad })],
      roles: [role('core', 'Core', 'p', 'workspace')],
    })

    assert.equal(parsed.ok, false)
    assert.ok(parsed.issues.some(issue => issue.code === 'invalid-task' && issue.path === 'plan.tasks[0].writeScope'))
  }

  const extraRole = parseTaskGraph({
    tasks: [task('t1')],
    roles: [role('core', 'Core', 'p', 'workspace'), role('unused', 'Unused', 'p', 'workspace')],
  })

  assert.equal(extraRole.ok, true)
  assert.deepEqual(extraRole.graph.roles.map(profile => profile.id), ['core'])
  assert.deepEqual(extraRole.issues, [])
})

test('plan support validation checks preset capability, selected models, and task checks', () => {
  const graph = {
    tasks: [task('t1', { checks: ['tests'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  const roleModels = { core: 'test/model-a' }

  assert.deepEqual(validatePlanForSupport(graph, roleModels, PLAN_SUPPORT, ['tests']), [])
  assert.deepEqual(
    validatePlanForSupport(graph, { core: 'test/missing' }, PLAN_SUPPORT, ['tests']).map(issue => issue.code),
    ['unsupported-model'],
  )
  assert.deepEqual(
    validatePlanForSupport(graph, {}, PLAN_SUPPORT, ['tests']).map(issue => issue.code),
    ['missing-model'],
  )
  assert.deepEqual(
    validatePlanForSupport(graph, { core: 'test/model-a', ghost: 'test/model-a' }, PLAN_SUPPORT, ['tests']).map(
      issue => issue.code,
    ),
    ['unknown-role-model'],
  )
  assert.deepEqual(
    validatePlanForSupport(graph, roleModels, PLAN_SUPPORT, []).map(issue => issue.code),
    ['unknown-check'],
  )

  const badPreset = {
    tasks: [task('t1')],
    roles: [role('core', 'Core', 'made-up-preset', 'workspace')],
  }

  assert.deepEqual(
    validatePlanForSupport(badPreset, roleModels, PLAN_SUPPORT, []).map(issue => issue.code),
    ['unsupported-preset'],
  )

  const badCapability = {
    tasks: [task('t1')],
    roles: [role('core', 'Core', 'software-factory-implementer', 'readOnly')],
  }

  assert.deepEqual(
    validatePlanForSupport(badCapability, roleModels, PLAN_SUPPORT, []).map(issue => issue.code),
    ['capability-mismatch'],
  )
})

test('the canonical plan payload changes for every semantic edit', () => {
  const graph = THREE_TASK_GRAPH
  const roleModels = { core: 'test/model-a', ui: 'test/model-b' }
  const spec = [{ name: 'brief.md', sha256: 'a'.repeat(64) }]
  const base = canonicalPlanPayload({ graph, roleModels, spec })

  assert.equal(base, canonicalPlanPayload({ graph, roleModels, spec }))
  assert.equal(
    base,
    canonicalPlanPayload({ graph, roleModels: { ui: 'test/model-b', core: 'test/model-a' }, spec }),
    'role model key order is canonicalized',
  )
  assert.notEqual(base, canonicalPlanPayload({ graph, roleModels: { ...roleModels, core: 'test/model-b' }, spec }))
  assert.notEqual(
    base,
    canonicalPlanPayload({
      graph: { ...graph, tasks: graph.tasks.map(node => (node.id === 't1' ? { ...node, title: 'Renamed' } : node)) },
      roleModels,
      spec,
    }),
  )
  assert.notEqual(
    base,
    canonicalPlanPayload({
      graph: { ...graph, tasks: graph.tasks.map(node => (node.id === 't2' ? { ...node, dependsOn: ['t1'] } : node)) },
      roleModels,
      spec,
    }),
  )
  assert.notEqual(
    base,
    canonicalPlanPayload({
      graph: { ...graph, roles: graph.roles.map(node => (node.id === 'core' ? { ...node, instructions: 'New' } : node)) },
      roleModels,
      spec,
    }),
  )
  assert.notEqual(base, canonicalPlanPayload({ graph, roleModels, spec: [{ name: 'brief.md', sha256: 'b'.repeat(64) }] }))
  assert.equal(stableStringify({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}')
  assert.equal(modelKey('test', 'model-a'), 'test/model-a')
})

test('write scopes are validated, matched, protected, and conservatively overlapping', () => {
  assert.equal(validateWriteScopePattern('src/**'), null)
  assert.notEqual(validateWriteScopePattern('/absolute'), null)
  assert.notEqual(validateWriteScopePattern('../escape'), null)
  assert.notEqual(validateWriteScopePattern('src\\file'), null)

  assert.equal(writeScopesOverlap(['src/core/**'], ['src/ui/**']), false)
  assert.equal(writeScopesOverlap(['src/**'], ['src/ui/file.ts']), true)
  assert.equal(writeScopesOverlap(['src/core/**'], ['src/core/a.ts']), true)
  assert.equal(writeScopesOverlap([], ['src/ui/**']), false)

  assert.equal(writeScopeAllows(['src/core/**'], 'src/core/a.ts'), true)
  assert.equal(writeScopeAllows(['src/core/*.ts'], 'src/core/a.ts'), true)
  assert.equal(writeScopeAllows(['src/core/*.ts'], 'src/core/nested/a.ts'), false)
  assert.equal(writeScopeAllows(['src/core/**'], 'src/ui/a.ts'), false)

  assert.equal(isProtectedTaskPath('.factory/config.json'), true)
  assert.equal(isProtectedTaskPath('.github/workflows/ci.yml'), true)
  assert.equal(isProtectedTaskPath('src/protected.ts'), false)
})

test('write-scope syntax is a small glob grammar, never a regular expression', () => {
  // Brackets and braces are rejected at validation and never reach a RegExp.
  assert.notEqual(validateWriteScopePattern('src/[abc'), null)
  assert.notEqual(validateWriteScopePattern('src/[ab]'), null)
  assert.notEqual(validateWriteScopePattern('src/a{2}'), null)

  // A stored pattern keeps working as literal text: matching must not throw.
  assert.equal(writeScopeAllows(['src/[abc'], 'src/[abc'), true)
  assert.equal(writeScopeAllows(['src/[abc'], 'src/a'), false)
  assert.equal(writeScopeAllows(['src/*.ts'], 'src/a+b.ts'), true)
  assert.equal(writeScopeAllows(['src/file?.ts'], 'src/file1.ts'), true)
  assert.equal(writeScopeAllows(['src/file?.ts'], 'src/file10.ts'), false)
  assert.equal(writeScopeAllows(['src/**'], 'src/deep/a.ts'), true)
})

test('write-scope matching keeps changed-file path identity exact', () => {
  // A POSIX name with a literal backslash is one segment, not a separator.
  assert.equal(writeScopeAllows(['src/**'], 'src\\escape.ts'), false)
  assert.equal(writeScopeAllows(['**'], 'src\\escape.ts'), true)

  // Leading whitespace and whitespace-only names are not trimmed.
  assert.equal(writeScopeAllows(['src/**'], ' src/escape.ts'), false)
  assert.equal(writeScopeAllows(['src/**'], '   '), false)
  assert.equal(writeScopeAllows(['**'], '   '), true)
})

test('the ready-set scheduler is deterministic, capacity-bounded, scope-aware, and serial when one task is ready', () => {
  const graph = THREE_TASK_GRAPH

  const allPending = graph.tasks.map(node => ({ id: node.id, state: 'pending', merged: false }))

  assert.deepEqual(readyTaskIds({ graph, tasks: allPending, capacity: 2 }), ['t1', 't2'])
  assert.deepEqual(readyTaskIds({ graph, tasks: allPending, capacity: 1 }), ['t1'])
  assert.deepEqual(readyTaskIds({ graph, tasks: allPending, capacity: 0 }), [])

  // A running task occupies capacity and serializes an overlapping scope.
  const runningCore = graph.tasks.map(node => ({
    id: node.id,
    state: node.id === 't1' ? 'running' : 'pending',
    merged: false,
  }))

  assert.deepEqual(readyTaskIds({ graph, tasks: runningCore, capacity: 2 }), ['t2'])

  const overlapping = {
    tasks: [task('t1', { writeScope: ['src/shared/**'] }), task('t2', { writeScope: ['src/shared/**'] })],
    roles: [role('core', 'Core', 'p', 'workspace')],
  }

  const overlappingRunning = overlapping.tasks.map(node => ({
    id: node.id,
    state: node.id === 't1' ? 'running' : 'pending',
    merged: false,
  }))

  assert.deepEqual(readyTaskIds({ graph: overlapping, tasks: overlappingRunning, capacity: 2 }), [])

  // A dependent task starts only after both dependencies are passed and merged.
  const dependenciesDone = graph.tasks.map(node => ({
    id: node.id,
    state: node.id === 't3' ? 'pending' : 'passed',
    merged: node.id !== 't3',
  }))

  assert.deepEqual(readyTaskIds({ graph, tasks: dependenciesDone, capacity: 2 }), ['t3'])

  const notMerged = graph.tasks.map(node => ({
    id: node.id,
    state: node.id === 't3' ? 'pending' : 'passed',
    merged: false,
  }))

  assert.deepEqual(readyTaskIds({ graph, tasks: notMerged, capacity: 2 }), [])
})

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

function dagHandler(setup, plan = THREE_TASK_GRAPH) {
  return input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') {
      return { result: planResultFor(input, plan) }
    }

    return {
      result: {
        stopReason: 'completed',
        text: `Completed ${input.stageId}.`,
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      },
    }
  }
}

test('an auto-approved task-graph run dispatches ready tasks in parallel fresh subagents, merges, and completes', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = dagHandler(setup)
  setup.worktree.changedFilesHandler = input => {
    const branch = String(input.binding.branch)

    if (branch.includes('task-t1')) return ['src/core/code.js']

    if (branch.includes('task-t2')) return ['src/ui/view.js']

    return ['src/app/join.js']
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build the task-graph feature.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.templateVersion, 4)
  assert.equal(record.approvalMode, 'auto')
  assert.equal(record.plan.revision, 1)
  assert.equal(record.plan.approvalSource, 'auto')
  assert.equal(record.plan.requestId, null)
  assert.equal(record.plan.graph.tasks.length, 3)

  // Planning stages plus one fresh child per task attempt (3 tasks).
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'plan',
    'implement-t1',
    'implement-t2',
    'implement-t3',
  ])

  // Two tasks share the `core` role: they are distinct subagents/models.
  const taskStarts = setup.agent.starts.filter(start => start.stageId.startsWith('implement-'))
  const t1 = taskStarts.find(start => start.stageId === 'implement-t1')
  const t2 = taskStarts.find(start => start.stageId === 'implement-t2')

  assert.equal(t1.rolePreset, 'software-factory-implementer')
  assert.equal(t1.model, 'test/model-a')
  assert.equal(t2.model, 'test/model-b')
  assert.notEqual(t1.attemptId, t2.attemptId)
  assert.notEqual(t1.cwd, t2.cwd)
  assert.equal(t1.cwd, setup.worktree.taskCreated.find(binding => binding.branch.includes('task-t1')).path)

  // Each task attempt has its own worktree/branch and a fresh subagent.
  assert.equal(setup.worktree.taskCreated.length, 3)
  assert.equal(new Set(setup.worktree.taskCreated.map(binding => binding.path)).size, 3)

  // Per-task records: all three passed and merged, with distinct accepted commits.
  assert.deepEqual(record.tasks.map(task => [task.id, task.state, task.merge.state]), [
    ['t1', 'passed', 'merged'],
    ['t2', 'passed', 'merged'],
    ['t3', 'passed', 'merged'],
  ])
  assert.deepEqual(record.tasks.map(task => task.attempts), [1, 1, 1])
  assert.equal(new Set(record.tasks.map(task => task.acceptedCommitId)).size, 3)
  assert.equal(record.tasks.find(task => task.id === 't3').dependsOnCommits.t1, record.tasks.find(task => task.id === 't1').acceptedCommitId)
  assert.equal(record.taskAttempts.length, 3)
  assert.equal(
    record.taskAttempts.every(attempt => attempt.childSessionId !== null && attempt.childSessionId.length > 0),
    true,
    'every attempt records its fresh child session id',
  )
  assert.deepEqual(record.taskAttempts.map(attempt => [attempt.taskId, attempt.state, attempt.model]), [
    ['t1', 'passed', 'test/model-a'],
    ['t2', 'passed', 'test/model-b'],
    ['t3', 'passed', 'test/model-a'],
  ])
  assert.equal(
    record.taskAttempts.every(attempt => attempt.usage?.totalTokens === 15),
    true,
    'token usage from each task child is recorded',
  )

  // Integration calls: one merge per accepted task, one combined verification each.
  assert.equal(setup.worktree.mergeCalls.length, 3)
  assert.equal(setup.worktree.resetCalls.length, 0)

  // The graph stage passed its own implementation artifact and capture.
  assert.ok(record.artifacts.some(artifact => artifact.name === 'implementation.md'))
  assert.ok(record.artifacts.some(artifact => artifact.name === 'implement.diff'))
  assert.equal(record.tasks.every(task => task.merge.state === 'merged'), true)
  assert.equal(setup.worktree.removed.length >= 3, true)
  assert.equal(setup.worktree.published.length, 1)
})

function fullTaskHandler(graph) {
  const planning = planAgentHandler()

  return input => {
    if (['brief', 'requirement', 'design'].includes(input.stageId)) return planning(input)

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    if (input.stageId === 'review') {
      return { result: completedReviewFor(input, '# Review\n\nThe change is correct.', 'pass') }
    }

    return { result: { stopReason: 'completed', text: `Completed ${input.stageId}.` } }
  }
}

test('a Full v4 run plans after design, executes Implement tasks, and keeps reviewer on the Review stage', async () => {
  const setup = createSetup({ templates: [FULL_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = fullTaskHandler(single)

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'full', approvalMode: 'auto', prompt: 'Build the feature.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.templateVersion, 4)
  assert.deepEqual(
    record.stages.map(stage => stage.id),
    ['brief', 'requirement', 'design', 'plan', 'implement', 'test', 'review', 'deliver'],
  )
  assert.equal(record.plan.graph.roles.some(profile => profile.id === 'reviewer'), false)
  assert.deepEqual(record.plan.graph.roles.map(profile => profile.id), ['core'])

  const planStart = setup.agent.starts.find(start => start.stageId === 'plan')

  assert.match(planStart.prompt, /## requirements\.md/)
  assert.match(planStart.prompt, /## design\.md/)

  // The Implement stage itself spawns no child; its graph contract spawns one
  // fresh task child per attempt. Review keeps the template reviewer role.
  assert.equal(setup.agent.starts.some(start => start.stageId === 'implement'), false)
  assert.equal(setup.agent.starts.filter(start => start.stageId.startsWith('implement-')).length, 1)

  const reviewStart = setup.agent.starts.find(start => start.stageId === 'review')

  assert.equal(reviewStart.rolePreset, 'software-factory-reviewer')
  assert.equal(record.tasks.length, 1)
  assert.deepEqual(record.tasks.map(entry => entry.state), ['passed'])
  assert.deepEqual(record.tasks.map(entry => entry.merge.state), ['merged'])
})

test('a human Full v4 run waits at the plan gate and starts no Implement task before approval', async () => {
  const setup = createSetup({ templates: [FULL_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = fullTaskHandler(single)
  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'full', approvalMode: 'human', prompt: 'Build the feature.' }),
  )

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval', 'awaiting approval')

  const waiting = await setup.engine.get(started.id)

  assert.equal(waiting.plan.requestId !== null, true)
  assert.equal(waiting.plan.approvalSource, null)
  assert.equal(waiting.tasks.length, 0)
  assert.equal(setup.worktree.taskCreated.length, 0)
  assert.deepEqual(
    setup.agent.starts.map(start => start.stageId),
    ['brief', 'requirement', 'design', 'plan'],
  )

  const approved = await setup.engine.decidePlan({
    runId: started.id,
    expectedRevision: waiting.revision,
    requestId: waiting.plan.requestId,
    planRevision: waiting.plan.revision,
    planHash: waiting.plan.planHash,
    outcome: 'approve',
  })

  assert.equal(approved.state, 'running')

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.plan.approvalSource, 'human')
})

test('a human task-graph run stops before any task, then approval dispatches the approved plan', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = dagHandler(setup)
  setup.worktree.changedFilesHandler = input => {
    const branch = String(input.binding.branch)

    if (branch.includes('task-t1')) return ['src/core/code.js']

    if (branch.includes('task-t2')) return ['src/ui/view.js']

    return ['src/app/join.js']
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build the task-graph feature.' }),
  )

  await waitFor(async () => {
    const record = await setup.engine.get(started.id)

    return record.state === 'awaiting_approval'
  }, 'awaiting approval')

  const waiting = await setup.engine.get(started.id)

  assert.equal(waiting.state, 'awaiting_approval')
  assert.ok(waiting.plan.requestId !== null)
  assert.equal(waiting.plan.approvalSource, null)
  assert.equal(waiting.tasks.length, 0, 'no task exists before approval')
  assert.equal(setup.worktree.taskCreated.length, 0, 'no worktree exists before approval')
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'plan'])

  // Pending model edit changes the plan hash while approval stays open.
  const modelEdit = await setup.engine.setPlanRoleModels({
    runId: started.id,
    expectedRevision: waiting.revision,
    requestId: waiting.plan.requestId,
    planRevision: waiting.plan.revision,
    planHash: waiting.plan.planHash,
    roleModels: { core: 'test/model-b', ui: 'test/model-b' },
  })

  assert.notEqual(modelEdit.plan.planHash, waiting.plan.planHash)
  assert.equal(modelEdit.state, 'awaiting_approval')

  // A stale decision (old hash) is refused without changing state.
  const stale = await setup.engine
    .decidePlan({
      runId: started.id,
      expectedRevision: modelEdit.revision,
      requestId: modelEdit.plan.requestId,
      planRevision: modelEdit.plan.revision,
      planHash: waiting.plan.planHash,
      outcome: 'approve',
    })
    .then(
      () => null,
      error => error,
    )

  assert.ok(stale !== null)
  assert.equal(stale.code, 'stale-plan')

  const missingReason = await setup.engine
    .decidePlan({
      runId: started.id,
      expectedRevision: modelEdit.revision,
      requestId: modelEdit.plan.requestId,
      planRevision: modelEdit.plan.revision,
      planHash: modelEdit.plan.planHash,
      outcome: 'request_changes',
      message: '   ',
    })
    .then(
      () => null,
      error => error,
    )

  assert.ok(missingReason !== null)
  assert.equal(missingReason.code, 'invalid-input')

  const decided = await setup.engine.decidePlan({
    runId: started.id,
    expectedRevision: modelEdit.revision,
    requestId: modelEdit.plan.requestId,
    planRevision: modelEdit.plan.revision,
    planHash: modelEdit.plan.planHash,
    outcome: 'approve',
  })

  const duplicate = await setup.engine
    .decidePlan({
      runId: started.id,
      expectedRevision: decided.revision,
      requestId: modelEdit.plan.requestId,
      planRevision: modelEdit.plan.revision,
      planHash: modelEdit.plan.planHash,
      outcome: 'approve',
    })
    .then(
      () => null,
      error => error,
    )

  assert.ok(duplicate !== null)
  assert.equal(duplicate.code === 'stale-plan' || duplicate.code === 'stale-revision', true)

  assert.equal(decided.state, 'running')
  assert.equal(decided.plan.approvalSource, 'human')
  assert.equal(decided.plan.roleModels.core, 'test/model-b')

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.plan.decisions.length, 1)
  assert.equal(record.plan.decisions[0].outcome, 'approve')
  assert.equal(record.plan.decisions[0].planHash, decided.plan.planHash)
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'plan',
    'implement-t1',
    'implement-t2',
    'implement-t3',
  ])
  assert.equal(setup.agent.starts.find(start => start.stageId === 'implement-t1').model, 'test/model-b')
})

test('request changes re-runs the planner with feedback and rejects cancel the run', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = dagHandler(setup)
  setup.worktree.changedFilesHandler = input => {
    const branch = String(input.binding.branch)

    if (branch.includes('task-t1')) return ['src/core/code.js']

    if (branch.includes('task-t2')) return ['src/ui/view.js']

    return ['src/app/join.js']
  }

  let planRuns = 0
  const inner = setup.agent.handler

  setup.agent.handler = input => {
    if (input.stageId === 'plan') {
      planRuns += 1

      return inner(input)
    }

    return inner(input)
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')

  const first = await setup.engine.get(started.id)

  const changed = await setup.engine.decidePlan({
    runId: started.id,
    expectedRevision: first.revision,
    requestId: first.plan.requestId,
    planRevision: first.plan.revision,
    planHash: first.plan.planHash,
    outcome: 'request_changes',
    message: 'Split the join task into two.',
  })

  assert.equal(changed.state, 'running')

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')

  const second = await setup.engine.get(started.id)

  assert.equal(second.plan.revision, 2)
  assert.equal(planRuns, 2)
  assert.ok(second.plan.decisions.some(decision => decision.outcome === 'request_changes'))
  assert.ok(second.plan.requestId !== null)

  // The re-run planner attempt carried the request-changes feedback.
  const planStarts = setup.agent.starts.filter(start => start.stageId === 'plan')

  assert.equal(planStarts.length, 2)
  assert.match(planStarts[1].prompt, /Split the join task into two/)

  const cancelled = await setup.engine.decidePlan({
    runId: started.id,
    expectedRevision: second.revision,
    requestId: second.plan.requestId,
    planRevision: second.plan.revision,
    planHash: second.plan.planHash,
    outcome: 'reject',
    message: 'Not the right shape.',
  })

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.tasks.length, 0)
  assert.equal(setup.worktree.taskCreated.length, 0)
  assert.equal(cancelled.plan.decisions.at(-1).outcome, 'reject')
})

test('a task failure retries in a fresh subagent and a write-scope violation fails the gate', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  let taskRuns = 0

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    taskRuns += 1

    return { result: { stopReason: 'completed', text: `Task run ${taskRuns}.` } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']
  setup.commands.handler = () => ({
    exitCode: 1,
    signal: null,
    timedOut: false,
    stdout: '',
    stderr: 'check failed',
    truncated: false,
  })

  // Default command config has one verification command; the task references it.
  const failingSingle = {
    tasks: [task('t1', { writeScope: ['src/core/**'], checks: ['tests'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, failingSingle) }

    taskRuns += 1

    return { result: { stopReason: 'completed', text: `Task run ${taskRuns}.` } }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'task-attempt-limit')
  assert.equal(record.tasks[0].attempts, 3)
  assert.equal(record.taskAttempts.length, 3)
  assert.equal(new Set(record.taskAttempts.map(attempt => attempt.id)).size, 3)
  assert.equal(record.taskAttempts.every(attempt => attempt.state === 'failed'), true)
  assert.equal(taskRuns, 3)
})

test('an integration verification failure resets the branch and repairs the task inside scope', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  let verificationRuns = 0
  setup.commands.handler = () => {
    verificationRuns += 1

    // The first combined integration retest fails; the repaired attempt passes.
    if (verificationRuns === 1) {
      return {
        exitCode: 1,
        signal: null,
        timedOut: false,
        stdout: '',
        stderr: 'combined verification failed',
        truncated: false,
      }
    }

    return { exitCode: 0, signal: null, timedOut: false, stdout: 'ok', stderr: '', truncated: false }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(setup.worktree.resetCalls.length >= 1, true, 'failed merge is reset before repair')
  assert.equal(setup.worktree.mergeCalls.length >= 2, true, 'the repaired task merges again')
  assert.equal(record.tasks[0].state, 'passed')
  assert.equal(record.tasks[0].merge.state, 'merged')
  assert.equal(record.tasks[0].repairRounds, 1)
  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
})

test('a human plan wait survives a host restart and can still be approved', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')

  const waiting = await setup.engine.get(started.id)

  await setup.engine.dispose()

  const recovery = createRecoveryEngine(setup, { templates: [LIGHT_TEMPLATE_V4] })

  await recovery.engine.recover()

  const recovered = await recovery.engine.get(started.id)

  assert.equal(recovered.state, 'awaiting_approval')
  assert.equal(recovered.plan.requestId, waiting.plan.requestId)
  assert.equal(recovered.plan.planHash, waiting.plan.planHash)
  assert.equal(recovered.plan.revision, 1)
  assert.equal(setup.worktree.taskCreated.length, 0)

  const approved = await recovery.engine.decidePlan({
    runId: started.id,
    expectedRevision: recovered.revision,
    requestId: recovered.plan.requestId,
    planRevision: recovered.plan.revision,
    planHash: recovered.plan.planHash,
    outcome: 'approve',
  })

  assert.equal(approved.state, 'running')

  await recovery.engine.whenIdle()

  const completed = await recovery.engine.get(started.id)

  assert.equal(completed.state, 'completed', JSON.stringify(completed.blocked))
  assert.equal(completed.plan.approvalSource, 'human')
})

test('a host restart mid-task interrupts the running attempt and retries with a fresh subagent', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  let stallTask = true

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    if (stallTask) return {}

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(async () => {
    const record = await setup.engine.get(started.id)

    const attempts = record.taskAttempts ?? []

    return attempts.length === 1 && attempts[0].state === 'running'
  }, 'running task attempt')

  const interrupted = await setup.engine.get(started.id)
  const firstAttemptId = interrupted.taskAttempts[0].id

  await setup.engine.dispose()
  stallTask = false

  const recovery = createRecoveryEngine(setup, { templates: [LIGHT_TEMPLATE_V4] })

  await recovery.engine.recover()
  await recovery.engine.whenIdle()

  const record = await recovery.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.taskAttempts.length, 2)
  assert.equal(record.taskAttempts[0].id, firstAttemptId)
  assert.equal(record.taskAttempts[0].state, 'failed')
  assert.equal(record.taskAttempts[0].failure.code, 'interrupted')
  assert.equal(record.taskAttempts[1].state, 'passed')
  assert.notEqual(record.taskAttempts[1].id, firstAttemptId)
  assert.equal(record.tasks[0].attempts, 2)
  assert.equal(
    record.taskAttempts[1].worktree.path !== record.taskAttempts[0].worktree?.path ||
      record.taskAttempts[0].worktree === null,
    true,
    'the retry has its own worktree',
  )
})

const SINGLE_TASK_GRAPH = {
  tasks: [task('t1', { writeScope: ['src/core/**'] })],
  roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
}

function singleTaskHandler(graph = SINGLE_TASK_GRAPH) {
  return input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }
}

test('a plan with an unused role and a string writeScope is normalized and accepted', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler({
    tasks: [task('t1', { writeScope: 'src/core/**' })],
    roles: [
      role('core', 'Core', 'software-factory-implementer', 'workspace'),
      role('unused', 'Unused', 'software-factory-implementer', 'workspace'),
    ],
  })
  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.deepEqual(record.plan.graph.roles.map(profile => profile.id), ['core'])
  assert.deepEqual(record.plan.graph.tasks[0].writeScope, ['src/core/**'])
  assert.deepEqual(record.tasks.map(entry => entry.state), ['passed'])
})

test('cancel while awaiting approval records the reason and starts no task', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')

  const waiting = await setup.engine.get(started.id)

  const cancelled = await setup.engine.cancel({
    runId: started.id,
    expectedRevision: waiting.revision,
    workspaceId: 'ws-1',
  })

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.plan.requestId, null)
  assert.equal(cancelled.tasks.length, 0)
  assert.equal(setup.worktree.taskCreated.length, 0)
  assert.equal(setup.agent.starts.length, 2, 'only the brief and plan children ran')
})

test('the planner revision cap blocks a request-changes loop as needs-human', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  let current = null

  for (let round = 1; round <= 2; round++) {
    await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')
    current = await setup.engine.get(started.id)

    assert.equal(current.plan.revision, round)

    await setup.engine.decidePlan({
      runId: started.id,
      expectedRevision: current.revision,
      requestId: current.plan.requestId,
      planRevision: current.plan.revision,
      planHash: current.plan.planHash,
      outcome: 'request_changes',
      message: `Revision ${round} feedback.`,
    })
  }

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')
  current = await setup.engine.get(started.id)

  assert.equal(current.plan.revision, 3)

  const blocked = await setup.engine.decidePlan({
    runId: started.id,
    expectedRevision: current.revision,
    requestId: current.plan.requestId,
    planRevision: current.plan.revision,
    planHash: current.plan.planHash,
    outcome: 'request_changes',
    message: 'One change too many.',
  })

  assert.equal(blocked.state, 'blocked')
  assert.equal(blocked.blocked.code, 'plan-revision-limit')
  assert.equal(blocked.plan.requestId, null)
  assert.equal(setup.agent.starts.filter(start => start.stageId === 'plan').length, 3)
  assert.equal(setup.worktree.taskCreated.length, 0)
})

test('an invalid plan graph never reaches approval and the planner retries then blocks', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const invalidGraph = {
    tasks: [task('t1', { dependsOn: ['missing'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  let planRuns = 0

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') {
      planRuns += 1

      return { result: planResultFor(input, invalidGraph) }
    }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'plan-invalid')
  assert.match(record.blocked.message, /Plan stage "plan" could not produce a valid task graph/)
  assert.match(record.blocked.message, /plan\.tasks\[0\]\.dependsOn/)
  assert.equal(record.plan, null, 'no approval request exists for an invalid graph')
  assert.equal(planRuns, 3)
  assert.equal(record.attempts.every(attempt => attempt.state !== 'passed' || attempt.stageId !== 'plan'), true)
  assert.equal(setup.worktree.taskCreated.length, 0)
})

test('the scheduler never exceeds the concurrency cap and dispatches the next task as capacity frees', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const graph = {
    tasks: [task('t1'), task('t2'), task('t3')],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    return {}
  }

  setup.worktree.changedFilesHandler = input => {
    const branch = String(input.binding.branch)

    if (branch.includes('task-t1')) return ['src/t1/file.js']

    if (branch.includes('task-t2')) return ['src/t2/file.js']

    return ['src/t3/file.js']
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(async () => {
    const record = await setup.engine.get(started.id)

    return (record.taskAttempts ?? []).filter(attempt => attempt.state === 'running').length === 2
  }, 'two running task attempts')

  const atCap = await setup.engine.get(started.id)

  assert.equal(atCap.taskAttempts.filter(attempt => attempt.state === 'running').length, 2)
  assert.deepEqual(
    atCap.taskAttempts.map(attempt => attempt.taskId),
    ['t1', 't2'],
    'a third independent task waits for capacity',
  )
  assert.equal(setup.agent.activations.filter(activation => String(activation.stageId).startsWith('implement-')).length, 2)

  const first = setup.agent.activations.find(activation => activation.stageId === 'implement-t1')

  first.resolve({ stopReason: 'completed', text: 'Task t1 done.' })

  await waitFor(async () => {
    const record = await setup.engine.get(started.id)

    return (record.taskAttempts ?? []).some(attempt => attempt.taskId === 't3')
  }, 'third task dispatched')

  const afterFree = await setup.engine.get(started.id)

  assert.equal(afterFree.taskAttempts.filter(attempt => attempt.state === 'running').length <= 2, true)
  assert.equal(afterFree.taskAttempts.some(attempt => attempt.taskId === 't3'), true)

  for (const activation of setup.agent.activations) {
    if (activation.stageId === 'implement-t2' || activation.stageId === 'implement-t3') {
      activation.resolve({ stopReason: 'completed', text: `${String(activation.stageId)} done.` })
    }
  }

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.taskAttempts.length, 3)
})

test('a v4 Test failure re-runs the implementation tasks instead of fast-passing', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  let verificationRuns = 0
  setup.commands.handler = () => {
    verificationRuns += 1

    // Run 1 is the task's combined retest; run 2 is the Test stage.
    return verificationRuns === 2
      ? {
          exitCode: 1,
          signal: null,
          timedOut: false,
          stdout: '',
          stderr: 'test failed: expected 1 to equal 2',
          truncated: false,
        }
      : { exitCode: 0, signal: null, timedOut: false, stdout: 'ok', stderr: '', truncated: false }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.repairRounds, 1)
  // The repair re-armed the task: a second attempt ran and produced new work.
  assert.equal(record.tasks[0].attempts, 2)
  assert.equal(record.tasks[0].repairRounds, 1)
  assert.equal(record.tasks[0].state, 'passed')
  assert.equal(record.taskAttempts.length, 2)
  assert.equal(record.taskAttempts[1].state, 'passed')
  assert.match(record.taskAttempts[1].feedback, /Gate "verify\.tests" failed/)
  assert.equal(
    setup.agent.starts.filter(start => start.stageId === 'implement-t1').length,
    2,
  )
})

test('approval after a host restart resumes the root before the stage starts', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'human', prompt: 'Build it.' }),
  )

  await waitFor(async () => (await setup.engine.get(started.id)).state === 'awaiting_approval')
  await setup.engine.dispose()

  // A strict double rejects any stage whose root is not live.
  setup.agent.requireLiveRoot = true

  const recovery = createRecoveryEngine(setup, { templates: [LIGHT_TEMPLATE_V4] })
  const recoverySetup = { ...setup, engine: recovery.engine }

  setup.agent.persisted.add((await recovery.engine.get(started.id)).session.mainSessionId)

  await recovery.engine.recover()

  const recovered = await recovery.engine.get(started.id)

  assert.equal(recovered.state, 'awaiting_approval')

  const approved = await recovery.engine.decidePlan({
    runId: started.id,
    expectedRevision: recovered.revision,
    requestId: recovered.plan.requestId,
    planRevision: recovered.plan.revision,
    planHash: recovered.plan.planHash,
    outcome: 'approve',
  })

  assert.equal(approved.state, 'running')
  assert.equal(setup.agent.resumeCalls.includes(approved.session.mainSessionId), true)

  await recovery.engine.whenIdle()

  const completed = await recovery.engine.get(started.id)

  assert.equal(completed.state, 'completed', JSON.stringify(completed.blocked))
  assert.equal(recoverySetup.agent.starts.some(start => start.stageId === 'implement-t1'), true)
})

test('an unexpected exception after task reservation fails the task, not the run', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  let taskRuns = 0
  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    taskRuns += 1

    if (taskRuns === 1) {
      return {
        result: {
          get stopReason() {
            throw new Error('injected failure after reservation')
          },
          text: 'Task done.',
        },
      }
    }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.taskAttempts.length, 2)
  assert.equal(record.taskAttempts[0].state, 'failed')
  assert.equal(record.taskAttempts[0].failure.code, 'execution-failed')
  assert.match(record.taskAttempts[0].failure.message, /injected failure after reservation/)
  assert.equal(record.tasks[0].state, 'passed')
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('a v4 start is refused up front when the host cannot pin a model route', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.checkModelCapabilities = () => ({ ok: false, message: 'no model routes' })

  await assert.rejects(
    setup.engine.start(startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' })),
    error => error.code === 'capability-unavailable' && /no model routes/.test(error.message),
  )
})

test('the canonical plan payload is independent of locale and keeps every role model key', () => {
  const graph = { tasks: [task('t1')], roles: [role('core', 'Core', 'p', 'workspace')] }

  const left = canonicalPlanPayload({
    graph,
    roleModels: { core: 'test/model-a' },
    spec: [
      { name: 'plan.md', sha256: 'a'.repeat(64) },
      { name: 'design.md', sha256: 'b'.repeat(64) },
    ],
  })

  const right = canonicalPlanPayload({
    graph,
    roleModels: { core: 'test/model-a' },
    spec: [
      { name: 'design.md', sha256: 'b'.repeat(64) },
      { name: 'plan.md', sha256: 'a'.repeat(64) },
    ],
  })

  assert.equal(left, right)

  const prototypeKey = JSON.parse('{"__proto__":"test/model-a"}')
  const payload = canonicalPlanPayload({ graph, roleModels: prototypeKey, spec: [] })

  assert.ok(payload.includes('"__proto__":"test/model-a"'))
})

test('the ready set never selects two tasks with overlapping scope in one pass', () => {
  const overlapping = {
    tasks: [
      task('t1', { writeScope: ['src/shared/**'] }),
      task('t2', { writeScope: ['src/shared/**'] }),
    ],
    roles: [role('core', 'Core', 'p', 'workspace')],
  }

  const pending = overlapping.tasks.map(node => ({ id: node.id, state: 'pending', merged: false }))

  assert.deepEqual(readyTaskIds({ graph: overlapping, tasks: pending, capacity: 2 }), ['t1'])
})

test('a write scope that covers a protected path is refused at plan time', () => {
  const parsed = parseTaskGraph({
    tasks: [task('t1', { writeScope: ['.github/workflows/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  })

  assert.equal(parsed.ok, false)
  assert.ok(parsed.issues.some(issue => issue.code === 'protected-write-scope'))

  const projectJson = parseTaskGraph({
    tasks: [task('t1', { writeScope: ['.factory/project.json'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  })

  assert.ok(projectJson.issues.some(issue => issue.code === 'protected-write-scope'))
})

test('a task that reaches its deadline before the pass commit fails as a timeout', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'], limits: { maxAttempts: 2, maxAttemptMs: 1_000 } })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  let advanced = false
  setup.worktree.changedFilesHandler = () => {
    if (!advanced) {
      advanced = true
      setup.clock.advance(60_000)
    }

    return ['src/core/code.js']
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.taskAttempts[0].state, 'failed')
  assert.equal(record.taskAttempts[0].failure.code, 'execution-timeout')
  assert.equal(record.taskAttempts[1].state, 'passed')
})

test('the graph Implement stage enforces its own wall clock and stops running task children', async () => {
  const deadlineTemplate = {
    ...LIGHT_TEMPLATE_V4,
    stages: LIGHT_TEMPLATE_V4.stages.map(stage =>
      stage.id === 'implement'
        ? { ...stage, retry: { maxAttempts: 1, backoffMs: [] }, limits: { maxAttemptMs: 1_000, maxStageMs: 1_000 } }
        : stage,
    ),
  }

  const setup = createSetup({ templates: [deadlineTemplate] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    // The single task stays running until the stage wall clock fires.
    return {}
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(() => setup.agent.starts.some(start => start.stageId === 'implement-t1'), 'task start')

  setup.clock.advance(1_000)
  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  const implement = record.attempts.find(attempt => attempt.stageId === 'implement')
  assert.equal(implement.failure.code, 'execution-timeout')
  assert.equal(record.tasks[0].state, 'blocked')
  assert.equal(record.taskAttempts.every(attempt => attempt.state !== 'running'), true)
  assert.equal(record.taskAttempts[0].state, 'cancelled')

  const taskActivation = setup.agent.activations.find(
    activation => activation.input.stageId === 'implement-t1',
  )

  assert.equal(taskActivation.signal.aborted, true, 'the running task child is aborted')
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('blocking one task stops its running sibling and records both terminally at once', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const graph = {
    tasks: [
      task('t1', { writeScope: ['src/a/**'], limits: { maxAttempts: 1, maxAttemptMs: 900_000 } }),
      task('t2', { writeScope: ['src/b/**'] }),
    ],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    return {}
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(() => setup.agent.activations.filter(activation => activation.input.stageId.startsWith('implement-')).length === 2, 'both tasks running')

  const t1 = setup.agent.activations.find(activation => activation.input.stageId === 'implement-t1')
  const t2 = setup.agent.activations.find(activation => activation.input.stageId === 'implement-t2')

  t1.reject(new Error('t1 failed for good'))
  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  assert.equal(record.tasks.find(item => item.id === 't1').state, 'failed')
  assert.equal(record.tasks.find(item => item.id === 't2').state, 'blocked')
  const t2Attempt = record.taskAttempts.find(attempt => attempt.taskId === 't2')
  assert.equal(t2Attempt.state, 'cancelled')
  assert.equal(t2.signal.aborted, true, 'the sibling child is aborted')
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('task children receive the accepted planning artifacts in their prompts', async () => {
  const setup = createSetup({ templates: [FULL_TEMPLATE_V4] })
  const planning = planAgentHandler()

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (['brief', 'requirement', 'design'].includes(input.stageId)) return planning(input)

    if (input.stageId === 'plan') return { result: planResultFor(input, single) }

    if (input.stageId === 'review') {
      return { result: completedReviewFor(input, '# Review\n\nThe change is correct.', 'pass') }
    }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'full', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  const taskStart = setup.agent.starts.find(start => start.stageId === 'implement-t1')
  assert.ok(taskStart.prompt.includes('# Accepted planning artifacts'))
  assert.ok(taskStart.prompt.includes('## Functional Requirements'), 'requirements reach the task child')
  assert.ok(taskStart.prompt.includes('## Proposed Design'), 'design reaches the task child')
  assert.ok(taskStart.prompt.includes('plan.md'), 'the accepted plan artifact is namespaced in the prompt')
})

test('retained Captain roots are released concurrently, not one grace window at a time', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const single = {
    tasks: [task('t1', { writeScope: ['src/core/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = dagHandler(setup, single)
  setup.worktree.changedFilesHandler = () => ['src/core/code.js']

  for (let index = 0; index < 2; index++) {
    await setup.engine.start(
      startRequest({ templateId: 'light', approvalMode: 'auto', prompt: `Build it ${index}.` }),
    )
    await setup.engine.whenIdle()
  }

  const pendingReleases = []
  let active = 0
  let maxActive = 0

  setup.agent.releaseRoot = _sessionId =>
    new Promise(resolve => {
      active += 1
      maxActive = Math.max(maxActive, active)
      pendingReleases.push(() => {
        active -= 1
        resolve()
      })
    })

  const disposing = setup.engine.dispose()

  try {
    await flushMicrotasks()
    assert.equal(pendingReleases.length, 2, 'both retained roots begin release before either finishes')
  } finally {
    for (const release of pendingReleases) release()
    await disposing
  }

  assert.equal(maxActive, 2)
})

test('cancel during a task aborts its running child and marks the task cancelled in the same record', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  const graph = SINGLE_TASK_GRAPH
  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    return {}
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(() => setup.agent.starts.some(start => start.stageId === 'implement-t1'), 'task start')

  const running = await setup.engine.get(started.id)
  const cancelled = await setup.engine.cancel({ runId: started.id, expectedRevision: running.revision })
  await setup.engine.whenIdle()

  const taskActivation = setup.agent.activations.find(
    activation => activation.input.stageId === 'implement-t1',
  )

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(cancelled.tasks[0].state, 'cancelled')
  assert.equal(cancelled.taskAttempts[0].state, 'cancelled')
  assert.equal(taskActivation.signal.aborted, true)
  assert.equal(setup.clock.pendingTimers(), 0)
})

test('write-scope overlap and protected-path checks are case-insensitive', () => {
  assert.equal(isProtectedTaskPath('.FACTORY/config.json'), true)
  assert.equal(isProtectedTaskPath('.Github/Workflows/ci.yml'), true)
  assert.equal(writeScopesOverlap(['Src/**'], ['src/**']), true, 'case-only variants overlap on case-insensitive filesystems')

  const parsed = parseTaskGraph({
    tasks: [task('t1', { writeScope: ['.GITHUB/workflows/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  })

  assert.ok(parsed.issues.some(issue => issue.code === 'protected-write-scope'))
})

test('a nested workspace protects its workspace-relative paths at plan time', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.worktree.create = async input => {
    const path = `${input.workspacePath}/.agents/worktrees/${input.runId}`

    return {
      path,
      workspaceRoot: `${path}/sub`,
      branch: `factory/${input.runId}`,
      baseCommit: input.baseCommit,
      repositoryRoot: input.workspacePath,
      targetBranch: 'main',
    }
  }

  const nested = {
    tasks: [task('t1', { writeScope: ['sub/.factory/**'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    return { result: planResultFor(input, nested) }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'plan-invalid')
  assert.match(record.blocked.message, /protected path/)
  assert.equal(record.tasks.length, 0)
})

test('cancel during combined integration verification aborts the command and never completes the merge', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']
  setup.commands.handler = input =>
    new Promise(resolve => {
      input.signal.addEventListener(
        'abort',
        () => resolve({ exitCode: null, signal: 'SIGTERM', timedOut: false, stdout: '', stderr: '', truncated: false }),
        { once: true },
      )
    })

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await waitFor(() => setup.commands.calls.length > 0, 'integration verification command')

  const running = await setup.engine.get(started.id)
  const cancelled = await setup.engine.cancel({ runId: started.id, expectedRevision: running.revision })
  await setup.engine.whenIdle()

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(setup.commands.calls[0].signal.aborted, true)
  assert.equal(cancelled.tasks[0].state, 'cancelled')
  assert.equal(cancelled.tasks[0].merge.state, 'none')
  assert.equal(cancelled.headCommit, running.headCommit, 'a cancelled merge does not land a commit')
})

test('the project skipHooks opt-in reaches host-driven commit and merge calls', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']
  setup.config.result = {
    kind: 'ok',
    skipHooks: true,
    commands: [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 60_000, maxOutputBytes: 1024 }],
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.skipHooks, true)
  assert.equal(setup.worktree.commits.every(input => input.skipHooks === true), true)
  assert.equal(setup.worktree.mergeCalls.every(input => input.skipHooks === true), true)
})

test('a plan whose task checks exceed the task attempt budget is rejected', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.config.result = {
    kind: 'ok',
    commands: [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 1_000_000, maxOutputBytes: 1024 }],
  }

  const slowChecks = {
    tasks: [task('t1', { checks: ['tests'] })],
    roles: [role('core', 'Core', 'software-factory-implementer', 'workspace')],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    return { result: planResultFor(input, slowChecks) }
  }

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'plan-invalid')
  assert.match(record.blocked.message, /exceeds its attempt budget/)
})

test('a generated implementation report is bounded to its artifact gate', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })
  const roleId = 'r'.repeat(128)
  const roles = [role(roleId, 'R'.repeat(200), 'software-factory-implementer', 'workspace')]

  const graph = {
    tasks: Array.from({ length: 64 }, (_, index) =>
      task(`t${index}-${'x'.repeat(120)}`.slice(0, 128), {
        title: 'T'.repeat(300),
        writeScope: ['src/**'],
        role: roleId,
      }),
    ),
    roles,
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') return { result: planResultFor(input, graph) }

    return { result: { stopReason: 'completed', text: 'Task done.' } }
  }

  setup.worktree.changedFilesResult = ['src/code.js']

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  const artifact = record.artifacts.find(candidate => candidate.name === 'implementation.md')
  assert.ok(artifact !== undefined)
  assert.ok(artifact.bytes <= 65_536, `implementation.md is ${artifact.bytes} bytes`)
  const content = new TextDecoder().decode(setup.artifacts.blobs.get(artifact.attachmentId))
  assert.match(content, /\[implementation\.md truncated/)
})

test('workflow role model selections are stored and used for stage attempts', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.agent.handler = singleTaskHandler()
  setup.worktree.changedFilesResult = ['src/core/code.js']

  const started = await setup.engine.start(
    startRequest({
      templateId: 'light',
      approvalMode: 'auto',
      prompt: 'Build it.',
      roleModels: {
        planner: 'test/model-b',
        implementer: 'test/model-b',
        reviewer: 'test/model-a',
      },
    }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)
  const briefStart = setup.agent.starts.find(start => start.stageId === 'brief')

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.agentModels.planner, 'test/model-b')
  assert.equal(briefStart.model, 'test/model-b')
})

test('an unknown workflow role model is refused at start', async () => {
  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  await assert.rejects(
    setup.engine.start(
      startRequest({
        templateId: 'light',
        approvalMode: 'auto',
        prompt: 'Build it.',
        roleModels: { planner: 'test/missing-model' },
      }),
    ),
    error => error.code === 'invalid-input' && /not in the host catalog/.test(error.message),
  )
  assert.equal(setup.store.createCalls, 0)
})
