import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completedFor,
  completedReviewFor,
  createRecoveryEngine,
  createSetup,
  startRequest,
  waitFor,
  withPlanningStages,
} from './support/factory-test-kit.mjs'
import { buildResultSchema } from '../src/factory/artifacts/index.ts'
import {
  FULL_TEMPLATE,
  IMPLEMENT_DIFF_MAX_BYTES,
  LIGHT_TEMPLATE,
} from '../src/factory/workflow/index.ts'

const IMPLEMENTATION = '# Implementation\n\nImplemented the change and its tests.'

const COMMAND_OK = {
  exitCode: 0,
  signal: null,
  timedOut: false,
  stdout: 'ok\n',
  stderr: '',
  truncated: false,
}

function implementHandler(content = IMPLEMENTATION) {
  return input => ({
    result: completedFor(input, [{ name: 'implementation.md', content }], {
      summary: 'Implemented the change.',
    }),
  })
}

function lightSetup() {
  return createSetup({ templates: [LIGHT_TEMPLATE] })
}

function fullSetup() {
  return createSetup({ templates: [FULL_TEMPLATE] })
}

function activeArtifacts(record) {
  return record.artifacts.filter(artifact => artifact.superseded !== true)
}

const LIGHT_PLANNING_ATTEMPTS = [['brief', 1, 'passed']]

const FULL_PLANNING_ATTEMPTS = [
  ['brief', 1, 'passed'],
  ['requirement', 1, 'passed'],
  ['design', 1, 'passed'],
]

test('a Light v3 run implements, verifies in the worktree, delivers, and removes the worktree', async () => {
  const setup = lightSetup()

  setup.agent.handler = withPlanningStages(implementHandler())

  const started = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.equal(record.templateVersion, 3)
  assert.equal(record.templateId, 'light')
  assert.equal(record.repairRounds, 0)

  // The planner and implementer are the DSH children; Test and Deliver are engine-owned.
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), ['brief', 'implement'])
  assert.equal(setup.agent.starts[0].rolePreset, 'software-factory-planner')
  assert.equal(setup.agent.starts[1].cwd, record.worktree.path)
  assert.equal(setup.agent.starts[1].rolePreset, 'software-factory-implementer')
  assert.equal(setup.worktree.headCalls.length, 0, 'first attempts do not read the worktree HEAD')
  assert.equal(setup.agent.starts[1].prompt.includes('# Attempt context'), false)
  assert.equal(setup.agent.starts[1].prompt.includes('# Prior attempt evidence'), false)

  // Verification ran the snapshotted config command in the worktree, not the main tree.
  assert.equal(setup.commands.calls.length, 1)
  assert.deepEqual(setup.commands.calls[0].argv, ['npm', 'test'])
  assert.equal(setup.commands.calls[0].cwd, record.worktree.path)

  assert.equal(setup.worktree.created.length, 1)
  assert.equal(setup.worktree.published.length, 1, 'a completed run publishes into the workspace')
  assert.deepEqual(setup.worktree.published[0], {
    binding: record.worktree,
    workspacePath: '/workspace/ws-1',
    commitId: 'commit-1',
  })
  assert.equal(setup.worktree.removed.length, 1, 'a completed run removes its worktree')
  assert.equal(setup.worktree.removeOptions[0].force, true)
  assert.equal(record.worktree.branch, `factory/${started.id}`)
  assert.equal(record.worktree.repositoryRoot, '/workspace/ws-1')
  assert.equal(record.worktree.baseCommit, 'base-commit-0')
  assert.equal(record.headCommit, 'commit-1')

  assert.deepEqual(record.artifacts.map(artifact => artifact.name), [
    'brief.md',
    'implementation.md',
    'implement.diff',
    'test-report.md',
    'delivery.md',
  ])
  assert.equal(record.artifacts.find(artifact => artifact.name === 'implement.diff').format, 'text')
  assert.equal(activeArtifacts(record).length, 5)
  assert.equal(record.artifacts.find(artifact => artifact.name === 'brief.md').commitId ?? null, null)
  assert.equal(
    record.artifacts
      .filter(artifact => artifact.name !== 'brief.md')
      .every(artifact => artifact.commitId === 'commit-1'),
    true,
  )
  assert.equal(record.artifacts.every(artifact => artifact.superseded !== true), true)

  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...LIGHT_PLANNING_ATTEMPTS,
      ['implement', 1, 'passed'],
      ['test', 1, 'passed'],
      ['deliver', 1, 'passed'],
    ],
  )

  // The checks stage snapshot carries the resolved command gate and a passing result.
  const testStage = record.stages.find(stage => stage.id === 'test')
  assert.deepEqual(testStage.gates.filter(gate => gate.type === 'command').map(gate => gate.id), [
    'verify.tests',
  ])
  const testAttempt = record.attempts.find(attempt => attempt.stageId === 'test')
  assert.deepEqual(
    testAttempt.gateResults.map(result => [result.gateId, result.status]),
    [
      ['test.output', 'pass'],
      ['verify.tests', 'pass'],
    ],
  )
})

test('a Light verification failure repairs through implement with bounded command evidence', async () => {
  const setup = lightSetup()
  let runs = 0

  setup.commands.handler = () => {
    runs += 1

    return runs === 1
      ? {
          exitCode: 1,
          signal: null,
          timedOut: false,
          stdout: '',
          stderr: 'test failed: expected 1 to equal 2',
          truncated: false,
        }
      : COMMAND_OK
  }

  setup.agent.handler = withPlanningStages(implementHandler())

  await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')
  assert.equal(record.repairRounds, 1)
  assert.equal(record.headCommit, 'commit-2')
  assert.equal(setup.commands.calls.length, 2)
  assert.equal(setup.worktree.commits.length, 2)
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'implement',
    'implement',
  ])

  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...LIGHT_PLANNING_ATTEMPTS,
      ['implement', 1, 'passed'],
      ['test', 1, 'failed'],
      ['implement', 2, 'passed'],
      ['test', 2, 'passed'],
      ['deliver', 1, 'passed'],
    ],
  )

  const repairImplement = record.attempts.find(
    attempt => attempt.stageId === 'implement' && attempt.number === 2,
  )

  assert.match(repairImplement.feedback, /verify\.tests/)
  assert.match(repairImplement.feedback, /test failed: expected 1 to equal 2/)
  assert.deepEqual(repairImplement.inputRefs.map(ref => ref.name), ['brief.md'])

  const repairPrompt = setup.agent.starts[2].prompt

  const acceptedSection = repairPrompt.slice(
    repairPrompt.indexOf('# Accepted input artifacts'),
    repairPrompt.indexOf('# Prior attempt evidence (context only)'),
  )

  const evidenceSection = repairPrompt.slice(
    repairPrompt.indexOf('# Prior attempt evidence (context only)'),
    repairPrompt.indexOf('# Required outputs'),
  )

  assert.ok(repairPrompt.includes('# Attempt context'))
  assert.ok(repairPrompt.includes(`- Branch: factory/${record.id}`))
  assert.ok(
    repairPrompt.includes(
      '- Current HEAD: commit-1 (contains work committed by earlier attempts)',
    ),
  )
  assert.ok(repairPrompt.includes('Test (test) attempt 1 failed (gate-failed)'))
  assert.ok(repairPrompt.includes('Run `git status --short` and `git log --oneline base-commit-0..HEAD`'))
  assert.ok(acceptedSection.includes('brief.md'))
  assert.equal(acceptedSection.includes('implementation.md'), false)
  assert.equal(acceptedSection.includes('implement.diff'), false)
  assert.ok(evidenceSection.includes('## implementation.md (sha256:'))
  assert.ok(evidenceSection.includes('## implement.diff (sha256:'))
  assert.ok(evidenceSection.includes('- Commit: commit-1'))
  assert.equal(evidenceSection.includes('diff --git'), false)
  assert.equal(repairPrompt.includes('# Repair feedback'), false)
  assert.ok(repairPrompt.includes('# Retry reminder'))
  assert.equal(setup.worktree.headCalls.length, 1)

  const superseded = record.artifacts.filter(artifact => artifact.superseded === true)
  const active = activeArtifacts(record)

  assert.ok(superseded.length >= 2, 'the first implementation evidence is superseded')
  assert.equal(superseded.every(artifact => artifact.commitId === 'commit-1'), true)
  assert.deepEqual(active.map(artifact => artifact.name), [
    'brief.md',
    'implementation.md',
    'implement.diff',
    'test-report.md',
    'delivery.md',
  ])
  assert.equal(
    active
      .filter(artifact => artifact.name !== 'brief.md')
      .every(artifact => artifact.commitId === 'commit-2'),
    true,
  )
})

test('a retry prompt still builds when prior evidence and worktree HEAD are unavailable', async () => {
  const setup = lightSetup()
  let runs = 0

  setup.commands.handler = () => {
    runs += 1

    return runs === 1
      ? {
          exitCode: 1,
          signal: null,
          timedOut: false,
          stdout: '',
          stderr: 'test failed: expected 1 to equal 2',
          truncated: false,
        }
      : COMMAND_OK
  }

  setup.agent.handler = withPlanningStages(implementHandler())
  setup.worktree.headResult = null
  setup.store.afterUpdate = (_current, next) => {
    const queued = next.attempts.at(-1)

    if (
      next.activeStageId !== 'implement' ||
      queued === undefined ||
      queued.number !== 2 ||
      queued.state !== 'queued'
    ) {
      return
    }

    for (const artifact of next.artifacts) {
      if (artifact.superseded === true) setup.artifacts.blobs.delete(artifact.attachmentId)
    }
  }

  await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')

  const prompt = setup.agent.starts[2].prompt

  const acceptedSection = prompt.slice(
    prompt.indexOf('# Accepted input artifacts'),
    prompt.indexOf('# Prior attempt evidence (context only)'),
  )

  const evidenceSection = prompt.slice(
    prompt.indexOf('# Prior attempt evidence (context only)'),
    prompt.indexOf('# Required outputs'),
  )

  assert.ok(prompt.includes('# Attempt context'))
  assert.ok(prompt.includes('- Current HEAD: unknown (the run worktree HEAD could not be read)'))
  assert.ok(prompt.includes('The run worktree HEAD was not available; its current commit is unknown.'))
  assert.ok(
    prompt.includes(
      'Previous artifact "implementation.md" could not be loaded for retry context and was omitted',
    ),
  )
  assert.ok(evidenceSection.includes('## implement.diff (sha256:'))
  assert.equal(evidenceSection.includes('## implementation.md (sha256:'), false)
  assert.ok(evidenceSection.includes('The full diff body is omitted from this retry context.'))
  assert.ok(acceptedSection.includes('## brief.md'))
  assert.equal(acceptedSection.includes('implementation.md'), false)
  assert.equal(prompt.includes('# Repair feedback'), false)
  assert.equal(setup.worktree.headCalls.length, 1)
})

test('a Full needs_revision review returns to implement and the new evidence binds to the new commit', async () => {
  const setup = fullSetup()
  let reviews = 0

  setup.commands.handler = () => COMMAND_OK
  setup.agent.handler = withPlanningStages(input => {
    if (input.stageId === 'review') {
      reviews += 1

      const reviewContent = [
        '# Review',
        '',
        '## Findings',
        '',
        'Needs a guard clause and a regression test.',
        '',
        'R'.repeat(9_000),
        '',
        'REVIEW_CONTEXT_TAIL',
      ].join('\n')

      return {
        result: completedReviewFor(
          input,
          reviewContent,
          reviews === 1 ? 'needs_revision' : 'pass',
        ),
      }
    }

    return implementHandler()(input)
  })

  await setup.engine.start(startRequest({ templateId: 'full', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')
  assert.equal(record.templateId, 'full')
  assert.equal(record.repairRounds, 1)
  assert.equal(record.headCommit, 'commit-2')
  assert.equal(setup.commands.calls.length, 2)
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'requirement',
    'design',
    'implement',
    'review',
    'implement',
    'review',
  ])

  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...FULL_PLANNING_ATTEMPTS,
      ['implement', 1, 'passed'],
      ['test', 1, 'passed'],
      ['review', 1, 'needs_revision'],
      ['implement', 2, 'passed'],
      ['test', 2, 'passed'],
      ['review', 2, 'passed'],
      ['deliver', 1, 'passed'],
    ],
  )

  const firstReview = record.attempts.find(
    attempt => attempt.stageId === 'review' && attempt.number === 1,
  )

  const repairImplement = record.attempts.find(
    attempt => attempt.stageId === 'implement' && attempt.number === 2,
  )

  const secondReview = record.attempts.find(
    attempt => attempt.stageId === 'review' && attempt.number === 2,
  )

  const secondTest = record.attempts.find(
    attempt => attempt.stageId === 'test' && attempt.number === 2,
  )

  assert.equal(firstReview.state, 'needs_revision')
  assert.equal(firstReview.failure.code, 'needs-revision')
  assert.match(repairImplement.feedback, /needs_revision/)
  assert.match(repairImplement.feedback, /guard clause/)
  assert.equal(firstReview.commitId, 'commit-1', 'the first review checked the first implementation commit')
  assert.deepEqual(repairImplement.inputRefs.map(ref => ref.name), [
    'brief.md',
    'requirements.md',
    'design.md',
  ])

  const repairPrompt = setup.agent.starts[5].prompt

  const acceptedSection = repairPrompt.slice(
    repairPrompt.indexOf('# Accepted input artifacts'),
    repairPrompt.indexOf('# Prior attempt evidence (context only)'),
  )

  const evidenceSection = repairPrompt.slice(
    repairPrompt.indexOf('# Prior attempt evidence (context only)'),
    repairPrompt.indexOf('# Required outputs'),
  )

  assert.ok(repairPrompt.includes('# Attempt context'))
  assert.ok(repairPrompt.includes('Review (review) attempt 1 requested revision (needs_revision)'))
  assert.ok(repairPrompt.includes('- review #1: needs_revision —'))
  assert.equal(repairPrompt.includes('needs_revision (needs-revision)'), false)
  assert.ok(repairPrompt.includes('Review decision: needs_revision.'))
  assert.ok(repairPrompt.includes('See review.md under "# Prior attempt evidence (context only)"'))
  assert.ok(
    repairPrompt.includes(
      '- Current HEAD: commit-1 (contains work committed by earlier attempts)',
    ),
  )
  assert.ok(repairPrompt.includes('R'.repeat(9_000)))
  assert.ok(repairPrompt.includes('REVIEW_CONTEXT_TAIL'))
  assert.ok(evidenceSection.indexOf('## review.md (sha256:') >= 0)
  assert.ok(
    evidenceSection.indexOf('## review.md (sha256:') <
      evidenceSection.indexOf('## implementation.md (sha256:'),
  )
  assert.ok(evidenceSection.includes('## implementation.md (sha256:'))
  assert.ok(evidenceSection.includes('## implement.diff (sha256:'))
  assert.ok(evidenceSection.includes('- Commit: commit-1'))
  assert.equal(acceptedSection.includes('review.md'), false)
  assert.equal(acceptedSection.includes('implementation.md'), false)
  assert.equal(repairPrompt.includes('# Repair feedback'), false)
  assert.equal(setup.worktree.headCalls.length, 2)

  // The final test/review evidence checks the second implementation commit, and
  // the first round's evidence can never satisfy it again.
  assert.equal(secondTest.commitId, 'commit-2')
  assert.equal(secondReview.commitId, 'commit-2')
  assert.equal(secondTest.inputRefs.find(ref => ref.name === 'implement.diff').commitId, 'commit-2')
  assert.equal(secondReview.inputRefs.find(ref => ref.name === 'implement.diff').commitId, 'commit-2')

  const active = activeArtifacts(record)

  const oldReview = record.artifacts.filter(
    artifact => artifact.name === 'review.md' && artifact.superseded === true,
  )

  assert.deepEqual(active.map(artifact => artifact.name), [
    'brief.md',
    'requirements.md',
    'design.md',
    'implementation.md',
    'implement.diff',
    'test-report.md',
    'review.md',
    'delivery.md',
  ])
  assert.equal(oldReview.length, 1)
  assert.equal(oldReview[0].commitId, 'commit-1')
  assert.equal(
    active
      .filter(artifact => !['brief.md', 'requirements.md', 'design.md'].includes(artifact.name))
      .every(artifact => artifact.commitId === 'commit-2'),
    true,
  )
})

test('a review retry after its own failure keeps its inputs and shows the previous failure and worktree HEAD', async () => {
  const setup = fullSetup()
  let reviews = 0

  setup.commands.handler = () => COMMAND_OK
  setup.agent.handler = withPlanningStages(input => {
    if (input.stageId === 'review') {
      reviews += 1

      if (reviews === 1) return { result: { stopReason: 'completed' } }

      return {
        result: completedReviewFor(
          input,
          '# Review\n\n## Findings\n\nAll clear.',
          'pass',
        ),
      }
    }

    return implementHandler()(input)
  })

  await setup.engine.start(startRequest({ templateId: 'full', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'requirement',
    'design',
    'implement',
    'review',
    'review',
  ])
  assert.deepEqual(
    record.attempts
      .filter(attempt => attempt.stageId === 'review')
      .map(attempt => [attempt.number, attempt.state]),
    [
      [1, 'failed'],
      [2, 'passed'],
    ],
  )

  const firstReview = record.attempts.find(
    attempt => attempt.stageId === 'review' && attempt.number === 1,
  )

  const secondReview = record.attempts.find(
    attempt => attempt.stageId === 'review' && attempt.number === 2,
  )

  assert.equal(firstReview.failure.code, 'invalid-result')
  assert.deepEqual(
    secondReview.inputRefs.map(ref => ref.id),
    firstReview.inputRefs.map(ref => ref.id),
  )

  const firstPrompt = setup.agent.starts[4].prompt
  const retryPrompt = setup.agent.starts[5].prompt

  const acceptedSection = retryPrompt.slice(
    retryPrompt.indexOf('# Accepted input artifacts'),
    retryPrompt.indexOf('# Prior attempt evidence (context only)'),
  )

  assert.equal(firstPrompt.includes('# Attempt context'), false)
  assert.ok(retryPrompt.includes('# Attempt context'))
  assert.ok(retryPrompt.includes('Attempt 1 failed (invalid-result)'))
  assert.ok(retryPrompt.includes('Missing structured result.'))
  assert.ok(
    retryPrompt.includes(
      '- Current HEAD: commit-1 (contains work committed by earlier attempts)',
    ),
  )
  assert.ok(retryPrompt.includes('Run `git status --short` and `git log --oneline base-commit-0..HEAD`'))
  assert.ok(acceptedSection.includes('## implementation.md'))
  assert.equal(acceptedSection.includes('## review.md'), false)
  assert.ok(
    retryPrompt.includes('No prior accepted artifacts from earlier attempts are available'),
  )
  assert.equal(retryPrompt.includes('# Repair feedback'), false)
  assert.equal(setup.worktree.headCalls.length, 1)
})

test('exhausting the repair-round cap blocks the run with repair-limit', async () => {
  const setup = lightSetup()

  setup.commands.handler = () => ({
    exitCode: 1,
    signal: null,
    timedOut: false,
    stdout: '',
    stderr: 'still failing',
    truncated: false,
  })
  setup.agent.handler = withPlanningStages(implementHandler())

  await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'repair-limit')
  assert.match(record.blocked.message, /repair-round limit of 2/)
  assert.equal(record.repairRounds, 2)
  assert.equal(setup.commands.calls.length, 3)
  assert.equal(setup.worktree.removed.length, 0, 'an incomplete run keeps its worktree')
  assert.deepEqual(setup.agent.starts.map(start => start.stageId), [
    'brief',
    'implement',
    'implement',
    'implement',
  ])
  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...LIGHT_PLANNING_ATTEMPTS,
      ['implement', 1, 'passed'],
      ['test', 1, 'failed'],
      ['implement', 2, 'passed'],
      ['test', 2, 'failed'],
      ['implement', 3, 'passed'],
      ['test', 3, 'failed'],
    ],
  )
})

test('a review result without the structured decision is rejected and never passes', async () => {
  const setup = fullSetup()

  setup.commands.handler = () => COMMAND_OK
  setup.agent.handler = withPlanningStages(input => {
    if (input.stageId === 'review') {
      // A completed review without a decision fails result validation.
      return {
        result: completedFor(input, [{ name: 'review.md', content: '# Review\n\nLooks fine.' }]),
      }
    }

    return implementHandler()(input)
  })

  await setup.engine.start(startRequest({ templateId: 'full', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'blocked')
  assert.equal(record.blocked.code, 'attempt-limit')
  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...FULL_PLANNING_ATTEMPTS,
      ['implement', 1, 'passed'],
      ['test', 1, 'passed'],
      ['review', 1, 'failed'],
      ['review', 2, 'failed'],
    ],
  )

  const firstReview = record.attempts.find(
    attempt => attempt.stageId === 'review' && attempt.number === 1,
  )

  assert.match(firstReview.failure.message, /decision/)
  assert.equal(record.artifacts.some(artifact => artifact.name === 'review.md'), false)
})

test('v3 start preconditions refuse invalid configs, unavailable worktrees, and missing capabilities', async () => {
  const cases = [
    {
      name: 'invalid config',
      prepare: setup => {
        setup.config.result = { kind: 'invalid', message: 'verify array is empty' }
      },
      code: 'verification-config-invalid',
    },
    {
      name: 'worktree unavailable',
      prepare: setup => {
        setup.worktree.createError = new Error('git worktree add refused')
      },
      code: 'worktree-unavailable',
    },
    {
      name: 'workspace could not be snapshotted',
      prepare: setup => {
        setup.worktree.inspectResult = { isRepository: false, clean: false, headCommit: null }
        setup.worktree.snapshotError = new Error('git init refused')
      },
      code: 'worktree-unavailable',
    },
    {
      name: 'write-capable child unavailable',
      prepare: setup => {
        setup.agent.capabilities = { ok: false, message: 'spawn provider missing' }
      },
      code: 'capability-unavailable',
    },
  ]

  for (const entry of cases) {
    const setup = lightSetup()

    entry.prepare(setup)

    await assert.rejects(
      () => setup.engine.start(startRequest({ templateId: 'light' })),
      error => {
        assert.equal(error.code, entry.code, `${entry.name}: ${error.message}`)

        return true
      },
    )
    assert.equal(setup.store.records.size, 0, `${entry.name} must not create a record`)

    // Nothing may be left behind: either no worktree was created or the
    // start-only worktree/branch was discarded again.
    if (setup.worktree.created.length > 0) {
      assert.equal(setup.worktree.removed.length, 1, `${entry.name} must discard its worktree`)
      assert.equal(setup.worktree.removeOptions[0].deleteBranch, true)
    }
  }
})

test('a fresh, commitless, or dirty workspace is snapshotted into the run base', async () => {
  const inspectResults = [
    { isRepository: false, clean: false, headCommit: null },
    { isRepository: true, clean: true, headCommit: null },
    { isRepository: true, clean: false, headCommit: 'base-commit-0' },
  ]

  for (const inspectResult of inspectResults) {
    const setup = lightSetup()

    setup.worktree.inspectResult = inspectResult
    setup.agent.handler = withPlanningStages(implementHandler())

    const started = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

    await setup.engine.whenIdle()

    const record = await setup.engine.get(started.id)

    assert.equal(record.state, 'completed')
    assert.deepEqual(setup.worktree.snapshotCalls, ['/workspace/ws-1'])
    assert.equal(setup.worktree.created[0].baseCommit, 'snapshot-commit-0')
  }
})

test('a missing verification config starts the run with no verification commands', async () => {
  const setup = lightSetup()

  setup.config.result = { kind: 'missing' }
  setup.agent.handler = withPlanningStages(implementHandler())

  const started = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.deepEqual(record.verification ?? [], [])
  assert.equal(setup.commands.calls.length, 0)

  const testStage = record.stages.find(stage => stage.id === 'test')

  assert.deepEqual(testStage.gates.map(gate => gate.id), ['test.output'])

  const testAttempt = record.attempts.find(attempt => attempt.stageId === 'test')

  assert.deepEqual(
    testAttempt.gateResults.map(result => [result.gateId, result.status]),
    [['test.output', 'pass']],
  )
})

test('a worktree is removed when the run record cannot be created', async () => {
  const setup = lightSetup()

  setup.agent.handler = implementHandler()
  setup.store.create = async () => {
    throw new Error('storage write failed')
  }

  await assert.rejects(
    () => setup.engine.start(startRequest({ templateId: 'light' })),
    error => error.code === 'storage-failed',
  )

  assert.equal(setup.worktree.created.length, 1)
  assert.equal(setup.worktree.removed.length, 1, 'the orphan worktree is removed')
  assert.equal(setup.worktree.removeOptions[0].deleteBranch, true)
  assert.equal(setup.store.records.size, 0)
})

test('a legacy plan start through the engine is refused before any worktree exists', async () => {
  const setup = lightSetup()

  await assert.rejects(
    () => setup.engine.start(startRequest({ templateId: 'plan', prompt: 'Plan.' })),
    error => error.code === 'unsupported-template',
  )

  assert.equal(setup.worktree.created.length, 0)
  assert.equal(setup.store.records.size, 0)
})

test('a v3 run recovers after restart by reattaching its worktree and completing', async () => {
  const setup = lightSetup()
  let implementStarts = 0

  setup.agent.handler = withPlanningStages(input => {
    implementStarts += 1

    if (implementStarts === 1) return {}

    return implementHandler()(input)
  })

  const started = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await waitFor(
    () => setup.agent.starts.some(start => start.stageId === 'implement'),
    'first implement activation',
  )

  const interruptedId = setup.agent.starts.find(start => start.stageId === 'implement').attemptId

  await setup.engine.dispose()

  const { engine: recovered, diagnostics } = createRecoveryEngine(setup, {
    templates: [LIGHT_TEMPLATE],
  })

  await recovered.recover()
  await waitFor(() => {
    const current = setup.store.records.get(started.id)

    return (
      current !== undefined &&
      current.attempts.length === 3 &&
      current.attempts[2].state === 'queued'
    )
  }, 'interrupted attempt requeued')

  const queued = setup.store.records.get(started.id).attempts[2]
  const waitMs = queued.notBefore - setup.clock.now()

  assert.equal(queued.stageId, 'implement')
  assert.equal(waitMs > 0, true)
  assert.match(queued.feedback, /interrupted/)

  setup.clock.advance(waitMs)

  await waitFor(() => setup.store.records.get(started.id).state === 'completed', 'completion')
  await recovered.whenIdle()

  const completed = setup.store.records.get(started.id)

  assert.deepEqual(
    completed.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...LIGHT_PLANNING_ATTEMPTS,
      ['implement', 1, 'failed'],
      ['implement', 2, 'passed'],
      ['test', 1, 'passed'],
      ['deliver', 1, 'passed'],
    ],
  )

  const interrupted = completed.attempts.find(
    attempt => attempt.stageId === 'implement' && attempt.number === 1,
  )

  assert.equal(interrupted.id, interruptedId)
  assert.equal(interrupted.failure.code, 'interrupted')
  assert.equal(setup.worktree.ensureCalls.length >= 1, true, 'the worktree is reattached before the retry')
  assert.equal(setup.worktree.removed.length, 1, 'the completed recovered run removes its worktree')
  assert.deepEqual(diagnostics, [])
})

test('cancelling while the worktree is still being ensured never starts the implementer', async () => {
  const setup = lightSetup()
  let releaseEnsure = () => undefined

  const ensureGate = new Promise(resolve => {
    releaseEnsure = resolve
  })

  let ensureStarted = false

  setup.worktree.ensure = async binding => {
    setup.worktree.ensureCalls.push(binding)
    ensureStarted = true
    await ensureGate
  }

  setup.agent.handler = withPlanningStages(implementHandler())

  const started = await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await waitFor(() => ensureStarted, 'ensure started')

  const current = await setup.engine.get(started.id)

  assert.equal(current.state, 'running')
  await setup.engine.cancel({ runId: started.id, expectedRevision: current.revision })
  releaseEnsure()
  await setup.engine.whenIdle()

  const cancelled = await setup.engine.get(started.id)

  assert.equal(cancelled.state, 'cancelled')
  assert.equal(setup.agent.starts.length, 0, 'no child may start after cancellation')
  assert.equal(setup.worktree.commits.length, 0)
})

test('the review result schema makes the decision a required field', () => {
  const reviewStage = FULL_TEMPLATE.stages.find(stage => stage.id === 'review')
  const schema = buildResultSchema({ runId: 'run-1', stage: reviewStage, attemptId: 'attempt-1' })

  assert.equal(schema.required.includes('decision'), true)
  assert.deepEqual(schema.properties.decision.enum, ['pass', 'needs_revision'])

  const implementStage = LIGHT_TEMPLATE.stages.find(stage => stage.id === 'implement')

  const implementSchema = buildResultSchema({
    runId: 'run-1',
    stage: implementStage,
    attemptId: 'attempt-1',
  })

  assert.equal(implementSchema.required.includes('decision'), false)
  assert.equal('decision' in implementSchema.properties, false)
})

test('a commit orphaned by a post-commit artifact failure is adopted on retry', async () => {
  const setup = lightSetup()
  let commits = 0

  setup.agent.handler = withPlanningStages(implementHandler())
  setup.worktree.commit = async input => {
    commits += 1
    setup.worktree.commits.push(input)

    if (commits === 1) {
      setup.artifacts.putError = new Error('transient artifact store failure')

      return { commitId: 'orphan-1', headCommit: 'orphan-1' }
    }

    return { commitId: null, headCommit: 'orphan-1' }
  }

  await setup.engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await waitFor(() => {
    const current = setup.store.records.get('run-1')

    return (
      current !== undefined &&
      current.attempts.length === 3 &&
      current.attempts[2].stageId === 'implement' &&
      current.attempts[2].state === 'queued'
    )
  }, 'retry queued after the post-commit failure')

  setup.clock.advance(2000)
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')
  assert.equal(record.headCommit, 'orphan-1')
  assert.deepEqual(
    record.attempts.map(attempt => [attempt.stageId, attempt.number, attempt.state]),
    [
      ...LIGHT_PLANNING_ATTEMPTS,
      ['implement', 1, 'failed'],
      ['implement', 2, 'passed'],
      ['test', 1, 'passed'],
      ['deliver', 1, 'passed'],
    ],
  )

  const failedImplement = record.attempts.find(
    attempt => attempt.stageId === 'implement' && attempt.number === 1,
  )

  assert.equal(failedImplement.failure.code, 'execution-failed')
  assert.equal(
    activeArtifacts(record)
      .filter(artifact => artifact.name !== 'brief.md')
      .every(artifact => artifact.commitId === 'orphan-1'),
    true,
  )
  assert.equal(setup.worktree.commits.length, 2)
})

test('an oversized captured diff is bounded with an explicit notice instead of failing', async () => {
  const setup = fullSetup()
  const oversizedDiff = `diff --git a/big.txt b/big.txt\n+${'x'.repeat(IMPLEMENT_DIFF_MAX_BYTES + 1_000)}\n`
  const oversizedBytes = Buffer.byteLength(oversizedDiff, 'utf8')

  setup.worktree.diffContent = oversizedDiff
  setup.commands.handler = () => COMMAND_OK
  setup.agent.handler = withPlanningStages(input => {
    if (input.stageId === 'review') {
      return { result: completedReviewFor(input, '# Review\n\n## Findings\n\nLooks good.', 'pass') }
    }

    return implementHandler()(input)
  })

  await setup.engine.start(startRequest({ templateId: 'full', prompt: 'Build it.' }))
  await setup.engine.whenIdle()

  const record = (await setup.engine.list())[0]

  assert.equal(record.state, 'completed')

  const diffRef = record.artifacts.find(artifact => artifact.name === 'implement.diff')

  assert.ok(diffRef)
  assert.ok(diffRef.bytes <= IMPLEMENT_DIFF_MAX_BYTES)

  const content = Buffer.from(await setup.artifacts.get(diffRef)).toString('utf8')

  assert.equal(
    content.startsWith(`[implement.diff truncated: the full change is ${oversizedBytes} bytes;`),
    true,
  )
  assert.equal(content.includes('The complete change is in commit commit-1'), true)

  const review = setup.agent.starts.find(start => start.stageId === 'review')

  assert.ok(review)
  assert.match(review.prompt, /truncated for the prompt/)
})

test('a start is refused when verification command timeouts exceed the Test stage attempt budget', async () => {
  const setup = lightSetup()

  setup.config.result = {
    kind: 'ok',
    commands: [{ id: 'tests', argv: ['npm', 'test'], timeoutMs: 1_200_001, maxOutputBytes: 1024 }],
  }

  await assert.rejects(
    setup.engine.start(startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' })),
    error => error.code === 'verification-config-invalid' && /worst case/.test(error.message),
  )
  assert.equal(setup.store.createCalls, 0, 'no run record is created')
  assert.equal(setup.worktree.removed.length, 1, 'the start-only worktree is cleaned up')
})

test('a generated test report is bounded to its artifact gate for large command output', async () => {
  const setup = lightSetup()

  setup.agent.handler = withPlanningStages(implementHandler())
  setup.config.result = {
    kind: 'ok',
    commands: Array.from({ length: 16 }, (_, index) => ({
      id: `cmd${index}`,
      argv: ['run'],
      timeoutMs: 1_000,
      maxOutputBytes: 65_536,
    })),
  }
  setup.commands.handler = () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdout: '😀'.repeat(2_000),
    stderr: '',
    truncated: false,
  })

  const started = await setup.engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build it.' }),
  )

  await setup.engine.whenIdle()

  const record = await setup.engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  const artifact = record.artifacts.find(candidate => candidate.name === 'test-report.md')
  assert.ok(artifact !== undefined)
  assert.ok(artifact.bytes <= 65_536, `test-report.md is ${artifact.bytes} bytes`)
  const content = new TextDecoder().decode(setup.artifacts.blobs.get(artifact.attachmentId))
  assert.match(content, /\[test-report\.md truncated/)
})
