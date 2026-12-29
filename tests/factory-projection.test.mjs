import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import {
  MAX_PROMPT_ARTIFACT_BYTES,
  MAX_PROMPT_FEEDBACK_CHARS,
  MAX_PROMPT_RETRY_EVIDENCE_CHARS,
  MAX_RUN_PROMPT_CHARS,
  TransitionError,
  beginExecution,
  blockRun,
  buildStagePrompt,
  cancelRun,
  newRunRecord,
  projectRunDetail,
  projectRunSummary,
  projectRunSummaryList,
  projectStageViews,
  promoteAttempt,
  recordAttemptFailure,
  recordAttemptPass,
} from '../src/factory/execution/index.ts'
import { buildResultSchema } from '../src/factory/artifacts/index.ts'
import { PLAN_TEMPLATE } from '../src/factory/workflow/index.ts'

const BASE_INPUT = {
  workspaceId: 'ws-1',
  workspacePath: '/workspace/ws-1',
  number: 1,
  workItemId: 'work-item-1',
  prompt: 'Build the thing with UNIQUE_PROMPT_MARKER.',
}

const ARTIFACT_CONTENT = {
  'brief.md': 'BRIEF_ARTIFACT_BODY',
  'requirements.md': 'REQUIREMENTS_ARTIFACT_BODY',
  'design.md': 'DESIGN_ARTIFACT_BODY',
}

const SUMMARY_KEYS = [
  'activeStageId',
  'baseCommit',
  'blocked',
  'branch',
  'createdAt',
  'finishedAt',
  'headCommit',
  'id',
  'number',
  'passedStageCount',
  'repairRounds',
  'reviewOutcome',
  'reviewRequired',
  'revision',
  'stageCount',
  'state',
  'templateId',
  'templateVersion',
  'workItemId',
]

const DETAIL_KEYS = [
  ...SUMMARY_KEYS,
  'approvalMode',
  'artifacts',
  'attempts',
  'plan',
  'prompt',
  'session',
  'stages',
  'taskAttempts',
  'tasks',
  'verification',
].sort()

function newRecord(now = 1000, ids = { runId: 'run-1', owner: 'engine-1' }, input = {}) {
  return newRunRecord({ ...BASE_INPUT, ...input }, PLAN_TEMPLATE, ids, now)
}

function expectRecord(result) {
  assert.ok(
    !(result instanceof TransitionError),
    result instanceof TransitionError ? `unexpected ${result.code}: ${result.message}` : '',
  )

  return result
}

function begin(record, now = record.createdAt + 1) {
  return expectRecord(
    beginExecution(record, {
      rootSessionId: 'root-session-1',
      attemptId: 'attempt-1',
      fencingToken: 1,
      now,
    }),
  )
}

function promote(record, now) {
  return expectRecord(promoteAttempt(record, { attemptId: record.activeAttemptId, now }))
}

function activeAttempt(record) {
  return record.attempts.find(attempt => attempt.id === record.activeAttemptId)
}

function activeStage(record) {
  return record.stages.find(stage => stage.id === record.activeStageId)
}

function artifactFor(stageId, name, content, attemptId, acceptedAt) {
  const sha256 = createHash('sha256').update(content).digest('hex')
  const idHash = createHash('sha256').update(`${stageId}\n${name}\n${sha256}`).digest('hex')

  return {
    id: `art-${idHash.slice(0, 32)}`,
    name,
    format: 'markdown',
    sha256,
    bytes: Buffer.byteLength(content),
    attachmentId: `sha256:${sha256}`,
    stageId,
    attemptId,
    acceptedAt,
  }
}

function gateResultsFor(stage, now) {
  return stage.gates.map(gate => ({
    gateId: gate.id,
    type: gate.type,
    status: 'pass',
    reasons: [],
    evidence: [{ kind: 'artifact', detail: 'ok' }],
    evaluatedAt: now,
  }))
}

function passActive(record, now, options = {}) {
  const attempt = activeAttempt(record)
  const stage = activeStage(record)

  const artifacts =
    options.artifacts ??
    stage.outputs.map(output =>
      artifactFor(stage.id, output.name, ARTIFACT_CONTENT[output.name], attempt.id, now),
    )

  return expectRecord(
    recordAttemptPass(record, {
      attemptId: attempt.id,
      result: { producerStatus: 'completed', summary: options.summary ?? `SUMMARY_MARKER_${stage.id}` },
      artifacts,
      gateResults: options.gateResults ?? gateResultsFor(stage, now),
      now,
      nextAttemptId: `attempt-${record.attempts.length + 1}`,
      fencingToken: record.nextFencingToken,
    }),
  )
}

function failActive(record, now, failure) {
  return expectRecord(
    recordAttemptFailure(record, {
      attemptId: record.activeAttemptId,
      failure,
      now,
      nextAttemptId: `attempt-${record.attempts.length + 1}`,
      fencingToken: record.nextFencingToken,
    }),
  )
}

/** brief attempt running at now+2. */
function start(now = 1000) {
  return promote(begin(newRecord(now), now + 1), now + 2)
}

function completedRecord(now = 1000) {
  let record = start(now)

  record = passActive(record, now + 3)
  record = promote(record, now + 4)
  record = passActive(record, now + 5)
  record = promote(record, now + 6)

  return passActive(record, now + 7)
}

function requirementLimitBlocked() {
  let record = promote(passActive(start(1000), 1003), 1004)

  record = failActive(record, 1005, { code: 'gate-failed', message: 'bad-1' })
  record = promote(record, 1006)
  record = failActive(record, 1007, { code: 'gate-failed', message: 'bad-2' })
  record = promote(record, 1008)

  return failActive(record, 1009, { code: 'gate-failed', message: 'bad-3' })
}

function stageStates(record) {
  return projectStageViews(record).map(stage => stage.state)
}

function stageCounts(record) {
  return projectStageViews(record).map(stage => stage.attemptCount)
}

function buildPrompt(record, inputs = [], overrides = {}) {
  return buildStagePrompt({
    run: record,
    stage: activeStage(record),
    attempt: activeAttempt(record),
    role: PLAN_TEMPLATE.roles[0],
    inputs,
    ...overrides,
  })
}

function recordAt(now, runId, number = 1) {
  return newRecord(now, { runId, owner: 'engine-1' }, { number })
}

test('a queued run summary has exactly the summary fields', () => {
  const summary = projectRunSummary(newRecord(1000))

  assert.deepEqual(summary, {
    id: 'run-1',
    number: 1,
    workItemId: 'work-item-1',
    templateId: 'plan',
    templateVersion: 2,
    state: 'queued',
    activeStageId: null,
    createdAt: 1000,
    finishedAt: null,
    revision: 1,
    blocked: null,
    stageCount: 3,
    passedStageCount: 0,
    branch: null,
    baseCommit: null,
    headCommit: null,
    repairRounds: 0,
    reviewRequired: false,
    reviewOutcome: null,
  })
  assert.deepEqual(Object.keys(summary).sort(), SUMMARY_KEYS)
})

test('summary state, active stage, and passed stage count follow the run', () => {
  const running = start(1000)

  assert.equal(running.revision, 3)

  let summary = projectRunSummary(running)

  assert.equal(summary.state, 'running')
  assert.equal(summary.activeStageId, 'brief')
  assert.equal(summary.passedStageCount, 0)
  assert.equal(summary.finishedAt, null)
  assert.equal(summary.reviewRequired, false)
  assert.equal(summary.reviewOutcome, null)

  const afterBrief = passActive(running, 1003)

  summary = projectRunSummary(afterBrief)

  assert.equal(summary.state, 'running')
  assert.equal(summary.activeStageId, 'requirement')
  assert.equal(summary.passedStageCount, 1)
  assert.equal(summary.revision, 4)

  const completed = completedRecord(1000)

  summary = projectRunSummary(completed)

  assert.equal(summary.state, 'completed')
  assert.equal(summary.activeStageId, null)
  assert.equal(summary.finishedAt, 1007)
  assert.equal(summary.passedStageCount, 3)
  assert.equal(summary.stageCount, 3)
  assert.equal(summary.revision, 8)
  assert.equal(summary.reviewRequired, false)
  assert.equal(summary.reviewOutcome, null)
  assert.equal(summary.blocked, null)

  const blocked = requirementLimitBlocked()

  summary = projectRunSummary(blocked)

  assert.equal(summary.state, 'blocked')
  assert.equal(summary.activeStageId, 'requirement')
  assert.equal(summary.passedStageCount, 1)
  assert.equal(summary.finishedAt, 1009)
  assert.deepEqual(summary.blocked, {
    code: 'attempt-limit',
    message: 'Stage "requirement" reached its attempt limit of 3.',
  })
  assert.equal(summary.reviewRequired, false)
})

test('detail view adds prompt, session, stages, attempts, and artifacts', () => {
  const afterBrief = passActive(start(1000), 1003)
  const detail = projectRunDetail(afterBrief)

  const expectedStages = [
    {
      id: 'brief',
      name: 'Brief',
      description: PLAN_TEMPLATE.stages[0].description,
      output: 'brief.md',
      kind: 'agent',
      state: 'passed',
      attemptCount: 1,
    },
    {
      id: 'requirement',
      name: 'Requirement',
      description: PLAN_TEMPLATE.stages[1].description,
      output: 'requirements.md',
      kind: 'agent',
      state: 'queued',
      attemptCount: 1,
    },
    {
      id: 'design',
      name: 'Design',
      description: PLAN_TEMPLATE.stages[2].description,
      output: 'design.md',
      kind: 'agent',
      state: 'queued',
      attemptCount: 0,
    },
  ]

  assert.deepEqual(projectStageViews(afterBrief), expectedStages)
  assert.deepEqual(detail, {
    ...projectRunSummary(afterBrief),
    prompt: afterBrief.prompt,
    approvalMode: 'auto',
    session: { mode: 'new', mainSessionId: 'root-session-1' },
    stages: expectedStages,
    attempts: afterBrief.attempts,
    artifacts: afterBrief.artifacts,
    verification: [],
    plan: null,
    tasks: [],
    taskAttempts: [],
  })
  assert.deepEqual(Object.keys(detail).sort(), DETAIL_KEYS)
  assert.equal('events' in detail, false)
  assert.equal('selected' in detail, false)
})

test('stage views cover queued and running runs', () => {
  assert.deepEqual(stageStates(newRecord(1000)), ['queued', 'queued', 'queued'])
  assert.deepEqual(stageCounts(newRecord(1000)), [0, 0, 0])
  assert.deepEqual(stageStates(begin(newRecord(1000), 1001)), ['queued', 'queued', 'queued'])
  assert.deepEqual(stageCounts(begin(newRecord(1000), 1001)), [1, 0, 0])

  const running = start(1000)

  assert.deepEqual(stageStates(running), ['running', 'queued', 'queued'])
  assert.deepEqual(stageCounts(running), [1, 0, 0])

  const afterBrief = passActive(running, 1003)

  assert.deepEqual(stageStates(afterBrief), ['passed', 'queued', 'queued'])
  assert.deepEqual(stageCounts(afterBrief), [1, 1, 0])
  assert.deepEqual(stageStates(promote(afterBrief, 1004)), ['passed', 'running', 'queued'])

  // A queued repair attempt shows the active stage as queued.
  const repaired = failActive(running, 1003, { code: 'invalid-result', message: 'bad' })

  assert.deepEqual(stageStates(repaired), ['queued', 'queued', 'queued'])
  assert.deepEqual(stageCounts(repaired), [2, 0, 0])

  let record = promote(passActive(start(1000), 1003), 1004)

  record = passActive(record, 1005)

  assert.deepEqual(stageStates(record), ['passed', 'passed', 'queued'])
  assert.deepEqual(stageCounts(record), [1, 1, 1])

  const designRunning = promote(record, 1006)

  assert.deepEqual(stageStates(designRunning), ['passed', 'passed', 'running'])
  assert.deepEqual(stageCounts(designRunning), [1, 1, 1])
  assert.deepEqual(stageStates(completedRecord(1000)), ['passed', 'passed', 'passed'])
  assert.deepEqual(stageCounts(completedRecord(1000)), [1, 1, 1])
})

test('stage views cover blocked runs', () => {
  const needsInput = failActive(start(1000), 1003, {
    code: 'producer-needs-input',
    message: 'Need input.',
  })

  assert.deepEqual(stageStates(needsInput), ['blocked', 'blocked', 'blocked'])
  assert.deepEqual(stageCounts(needsInput), [1, 0, 0])
  assert.equal(projectRunSummary(needsInput).passedStageCount, 0)

  const blockedQueued = expectRecord(
    blockRun(newRecord(1000), { code: 'capability-unavailable', message: 'No.', now: 1001 }),
  )

  assert.deepEqual(stageStates(blockedQueued), ['blocked', 'blocked', 'blocked'])
  assert.deepEqual(stageCounts(blockedQueued), [0, 0, 0])

  const requirementBlocked = requirementLimitBlocked()

  assert.deepEqual(stageStates(requirementBlocked), ['passed', 'blocked', 'blocked'])
  assert.deepEqual(stageCounts(requirementBlocked), [1, 3, 0])
  assert.equal(projectRunSummary(requirementBlocked).passedStageCount, 1)
})

test('stage views cover cancelled runs and remaining run state vocabulary', () => {
  assert.deepEqual(stageStates(cancelRun(newRecord(1000), { now: 1001 })), [
    'cancelled',
    'cancelled',
    'cancelled',
  ])
  assert.deepEqual(stageCounts(cancelRun(newRecord(1000), { now: 1001 })), [0, 0, 0])
  assert.deepEqual(stageStates(cancelRun(start(1000), { now: 1003 })), [
    'cancelled',
    'cancelled',
    'cancelled',
  ])
  assert.deepEqual(stageCounts(cancelRun(start(1000), { now: 1003 })), [1, 0, 0])

  const cancelAfterBrief = cancelRun(promote(passActive(start(1000), 1003), 1004), { now: 1005 })

  assert.deepEqual(stageStates(cancelAfterBrief), ['passed', 'cancelled', 'cancelled'])
  assert.deepEqual(stageCounts(cancelAfterBrief), [1, 1, 0])

  const cancelledBlocked = cancelRun(requirementLimitBlocked(), { now: 1010 })

  assert.deepEqual(stageStates(cancelledBlocked), ['passed', 'cancelled', 'cancelled'])
  assert.deepEqual(stageCounts(cancelledBlocked), [1, 3, 0])

  // `failed` and `awaiting_*` are vocabulary-only in M1; projections still map them.
  const running = start(1000)
  const runningAttempt = activeAttempt(running)

  const failedRecord = {
    ...running,
    state: 'failed',
    activeAttemptId: null,
    attempts: [
      {
        ...runningAttempt,
        state: 'failed',
        failure: { code: 'invalid-result', message: 'bad' },
        finishedAt: 1003,
      },
    ],
  }

  assert.deepEqual(stageStates(failedRecord), ['failed', 'queued', 'queued'])
  assert.deepEqual(stageCounts(failedRecord), [1, 0, 0])

  for (const state of ['awaiting_approval', 'awaiting_decision']) {
    assert.deepEqual(stageStates({ ...running, state }), ['running', 'queued', 'queued'])
  }

  const needsRevision = {
    ...running,
    attempts: [{ ...runningAttempt, state: 'needs_revision' }],
  }

  assert.deepEqual(stageStates(needsRevision), ['failed', 'queued', 'queued'])
})

test('a template without a review stage reports no independent review', () => {
  for (const record of [
    newRecord(1000),
    start(1000),
    failActive(start(1000), 1003, { code: 'producer-blocked', message: 'x' }),
    cancelRun(start(1000), { now: 1003 }),
    completedRecord(1000),
    { ...newRecord(1000), state: 'completed', finishedAt: 1001 },
  ]) {
    const summary = projectRunSummary(record)

    assert.equal(summary.reviewRequired, false)
    assert.equal(summary.reviewOutcome, null)
  }
})

test('the list helper returns summaries newest first without mutating input', () => {
  const older = recordAt(1000, 'run-a')
  const newest = recordAt(3000, 'run-b')
  const middle = recordAt(2000, 'run-c')
  const input = [older, newest, middle]
  const list = projectRunSummaryList(input)

  assert.deepEqual(
    list.map(view => view.id),
    ['run-b', 'run-c', 'run-a'],
  )
  assert.deepEqual(
    input.map(record => record.id),
    ['run-a', 'run-b', 'run-c'],
  )
  assert.deepEqual(list[0], projectRunSummary(newest))
  assert.equal('prompt' in list[0], false)
  assert.equal('stages' in list[0], false)
  assert.equal('attempts' in list[0], false)
  assert.equal('artifacts' in list[0], false)
  assert.equal('session' in list[0], false)

  // Equal timestamps break ties by run number, then id, descending.
  assert.deepEqual(
    projectRunSummaryList([recordAt(2000, 'run-c', 1), recordAt(2000, 'run-d', 2)]).map(
      view => view.id,
    ),
    ['run-d', 'run-c'],
  )
  assert.deepEqual(
    projectRunSummaryList([recordAt(2000, 'run-x', 1), recordAt(2000, 'run-y', 1)]).map(
      view => view.id,
    ),
    ['run-y', 'run-x'],
  )
  assert.deepEqual(projectRunSummaryList([]), [])
})

test('the prompt includes role, identities, prompt, inputs, outputs, gates, and exact schema', () => {
  const running = start(1000)
  const briefArtifact = artifactFor('brief', 'brief.md', ARTIFACT_CONTENT['brief.md'], 'attempt-1', 1003)

  const gateResults = [
    {
      gateId: 'brief.output',
      type: 'artifact',
      status: 'pass',
      reasons: [],
      evidence: [{ kind: 'artifact', detail: 'BRIEF_GATE_EVIDENCE_MARKER' }],
      evaluatedAt: 1003,
    },
  ]

  const afterBrief = passActive(running, 1003, {
    artifacts: [briefArtifact],
    gateResults,
    summary: 'BRIEF_TRANSCRIPT_SUMMARY_MARKER',
  })

  const record = promote(afterBrief, 1004)
  const stage = activeStage(record)
  const attempt = activeAttempt(record)
  const prompt = buildPrompt(record, [{ ref: briefArtifact, content: ARTIFACT_CONTENT['brief.md'] }])
  const schema = buildResultSchema({ runId: 'run-1', stage, attemptId: 'attempt-2' })

  assert.ok(prompt.startsWith(PLAN_TEMPLATE.roles[0].instructions))
  assert.ok(prompt.includes('# Run identity'))
  assert.ok(prompt.includes('- Run id: run-1'))
  assert.ok(prompt.includes('- Work item id: work-item-1'))
  assert.ok(prompt.includes('- Template: plan (version 2)'))
  assert.ok(prompt.includes('- Stage: Requirement (requirement), stage 2 of 3'))
  assert.ok(prompt.includes('- Role: planner'))
  assert.ok(prompt.includes('- Attempt: 1'))
  assert.ok(prompt.includes('- Attempt id: attempt-2'))
  assert.ok(
    prompt.includes(
      '- Result identity constants: runId = "run-1", stageId = "requirement", attemptId = "attempt-2"',
    ),
  )
  assert.ok(prompt.includes('# Work item prompt'))
  assert.ok(prompt.includes('Build the thing with UNIQUE_PROMPT_MARKER.'))
  assert.ok(prompt.includes('# Accepted input artifacts'))
  assert.ok(
    prompt.includes(
      `## brief.md (sha256: ${briefArtifact.sha256}, ${briefArtifact.bytes} bytes)`,
    ),
  )
  assert.ok(prompt.includes(ARTIFACT_CONTENT['brief.md']))
  assert.ok(prompt.includes('# Required outputs'))
  assert.ok(prompt.includes('## requirements.md'))
  assert.ok(prompt.includes('- Required gate: requirement.output'))
  assert.ok(prompt.includes('- Maximum UTF-8 bytes: 65536'))
  assert.ok(prompt.includes('- Minimum non-whitespace characters (whole artifact): 400'))
  assert.ok(prompt.includes('  - Functional Requirements: at least 100'))
  assert.ok(prompt.includes('  - Non-functional Requirements: at least 60'))
  assert.ok(prompt.includes('  - Acceptance Criteria: at least 80'))
  assert.ok(prompt.includes('  - Open Questions: at least 20'))
  assert.ok(prompt.includes('# Declared gates'))
  assert.ok(prompt.includes('- requirement.output: artifact gate over requirements.md'))
  assert.ok(
    prompt.includes(
      'required sections: Functional Requirements >= 100, Non-functional Requirements >= 60, Acceptance Criteria >= 80, Open Questions >= 20',
    ),
  )
  assert.ok(prompt.includes('# Structured result'))
  assert.ok(prompt.includes('Return exactly one JSON object as your entire final assistant message'))
  assert.equal(prompt.includes('structured_output'), false)
  assert.ok(prompt.includes('```json'))
  assert.ok(prompt.includes(JSON.stringify(schema, null, 2)))
  assert.ok(prompt.includes('"stageId": {'))
  assert.ok(prompt.includes('"const": "requirement"'))
  assert.ok(prompt.includes('"const": "attempt-2"'))
  assert.ok(prompt.includes('needs_input'))
  assert.ok(prompt.includes('producerStatus "completed"'))

  // No repair feedback on a first attempt, and no other stage's transcript.
  assert.equal(prompt.includes('# Repair feedback'), false)
  assert.equal(prompt.includes('# Attempt context'), false)
  assert.equal(prompt.includes('# Prior attempt evidence'), false)
  assert.equal(prompt.includes('# Retry reminder'), false)
  assert.equal(prompt.includes('attempt-1'), false)
  assert.equal(prompt.includes('BRIEF_TRANSCRIPT_SUMMARY_MARKER'), false)
  assert.equal(prompt.includes('BRIEF_GATE_EVIDENCE_MARKER'), false)
  assert.equal(prompt.includes('Design (design)'), false)
  assert.equal(prompt.includes('design.md'), false)
  assert.equal(prompt.includes('gate.evaluated'), false)
  assert.equal(prompt.includes('artifact.accepted'), false)

  assert.equal(attempt.id, 'attempt-2')
})

test('each stage prompt names its output, section outline, and limits', () => {
  const briefRecord = start(1000)
  const briefPrompt = buildPrompt(briefRecord)

  assert.ok(briefPrompt.includes('- Stage: Brief (brief), stage 1 of 3'))
  assert.ok(briefPrompt.includes('- Attempt: 1'))
  assert.ok(briefPrompt.includes('- Attempt id: attempt-1'))
  assert.ok(briefPrompt.includes('No accepted input artifacts.'))
  assert.ok(briefPrompt.includes('## brief.md'))
  assert.ok(briefPrompt.includes('- Maximum UTF-8 bytes: 65536'))
  assert.ok(briefPrompt.includes('- Minimum non-whitespace characters (whole artifact): 300'))
  assert.ok(briefPrompt.includes('  - Problem: at least 80'))
  assert.ok(briefPrompt.includes('  - Goals: at least 80'))
  assert.ok(briefPrompt.includes('  - Constraints: at least 40'))
  assert.ok(briefPrompt.includes('  - Success Criteria: at least 40'))
  assert.ok(briefPrompt.includes('- brief.output: artifact gate over brief.md'))

  const briefArtifact = artifactFor('brief', 'brief.md', ARTIFACT_CONTENT['brief.md'], 'attempt-1', 1003)
  const afterBrief = passActive(briefRecord, 1003, { artifacts: [briefArtifact] })
  const requirementRecord = promote(afterBrief, 1004)
  const requirementAttempt = activeAttempt(requirementRecord)

  const requirementPrompt = buildPrompt(requirementRecord, [
    { ref: briefArtifact, content: ARTIFACT_CONTENT['brief.md'] },
  ])

  assert.ok(requirementPrompt.includes('- Stage: Requirement (requirement), stage 2 of 3'))
  assert.ok(requirementPrompt.includes('- Attempt id: attempt-2'))
  assert.ok(requirementPrompt.includes('## requirements.md'))
  assert.ok(requirementPrompt.includes('- Minimum non-whitespace characters (whole artifact): 400'))
  assert.ok(requirementPrompt.includes('  - Functional Requirements: at least 100'))
  assert.ok(requirementPrompt.includes('  - Non-functional Requirements: at least 60'))
  assert.ok(requirementPrompt.includes('  - Acceptance Criteria: at least 80'))
  assert.ok(requirementPrompt.includes('  - Open Questions: at least 20'))
  assert.ok(requirementPrompt.includes('## brief.md (sha256: '))
  assert.equal(requirementAttempt.inputRefs[0].id, briefArtifact.id)

  const requirementArtifact = artifactFor(
    'requirement',
    'requirements.md',
    ARTIFACT_CONTENT['requirements.md'],
    'attempt-2',
    1005,
  )

  const afterRequirement = passActive(requirementRecord, 1005, {
    artifacts: [requirementArtifact],
  })

  const designRecord = promote(afterRequirement, 1006)

  const designInputs = activeAttempt(designRecord).inputRefs.map(ref => ({
    ref,
    content: ARTIFACT_CONTENT[ref.name],
  }))

  const designPrompt = buildPrompt(designRecord, designInputs)

  assert.ok(designPrompt.includes('- Stage: Design (design), stage 3 of 3'))
  assert.ok(designPrompt.includes('- Attempt id: attempt-3'))
  assert.ok(designPrompt.includes('## design.md'))
  assert.ok(designPrompt.includes('- Minimum non-whitespace characters (whole artifact): 600'))
  assert.ok(designPrompt.includes('  - Context: at least 60'))
  assert.ok(designPrompt.includes('  - Proposed Design: at least 160'))
  assert.ok(designPrompt.includes('  - Components and Interfaces: at least 120'))
  assert.ok(designPrompt.includes('  - Data and State: at least 60'))
  assert.ok(designPrompt.includes('  - Risks: at least 60'))
  assert.ok(designPrompt.includes('  - Validation Plan: at least 80'))
  assert.ok(designPrompt.includes('## brief.md (sha256: '))
  assert.ok(designPrompt.includes('## requirements.md (sha256: '))
  assert.ok(designPrompt.includes(ARTIFACT_CONTENT['brief.md']))
  assert.ok(designPrompt.includes(ARTIFACT_CONTENT['requirements.md']))
  assert.ok(
    designPrompt.indexOf('## brief.md (sha256: ') <
      designPrompt.indexOf('## requirements.md (sha256: '),
  )
  assert.deepEqual(
    designInputs.map(input => input.ref.name),
    ['brief.md', 'requirements.md'],
  )
})

test('repair feedback appears only when present and is bounded', () => {
  const running = start(1000)
  const firstPrompt = buildPrompt(running)

  assert.equal(firstPrompt.includes('# Repair feedback'), false)

  const failure = { code: 'invalid-result', message: 'Repair the result: missing section.' }
  const repaired = failActive(running, 1003, failure)

  assert.equal(activeAttempt(repaired).feedback, failure.message)

  const repairedRecord = promote(repaired, 1004)
  const repairPrompt = buildPrompt(repairedRecord)

  assert.ok(repairPrompt.includes('# Repair feedback'))
  assert.ok(repairPrompt.includes(failure.message))
  assert.ok(repairPrompt.includes('- Attempt: 2'))
  assert.ok(repairPrompt.includes('- Attempt id: attempt-2'))
  assert.equal(repairPrompt.includes('attempt-1'), false)
  assert.equal(repairPrompt.includes('SUMMARY_MARKER_brief'), false)

  assert.equal(MAX_PROMPT_FEEDBACK_CHARS, 8000)

  const attempt = activeAttempt(repairedRecord)
  const longFeedback = 'f'.repeat(8000) + 'FEEDBACK_TAIL'

  const boundedPrompt = buildPrompt(repairedRecord, [], {
    attempt: { ...attempt, feedback: longFeedback },
  })

  assert.ok(boundedPrompt.includes('f'.repeat(8000)))
  assert.equal(boundedPrompt.includes('FEEDBACK_TAIL'), false)

  const emojiPrompt = buildPrompt(repairedRecord, [], {
    attempt: { ...attempt, feedback: '😀'.repeat(8000) + 'EMOJI_TAIL' },
  })

  assert.ok(emojiPrompt.includes('😀'.repeat(8000)))
  assert.equal(emojiPrompt.includes('EMOJI_TAIL'), false)

  assert.equal(
    buildPrompt(repairedRecord, [], { attempt: { ...attempt, feedback: '' } }).includes(
      '# Repair feedback',
    ),
    false,
  )
  assert.equal(
    buildPrompt(repairedRecord, [], { attempt: { ...attempt, feedback: null } }).includes(
      '# Repair feedback',
    ),
    false,
  )
})

test('retry context renders the handoff and context-only evidence without replacing accepted inputs', () => {
  const running = start(1000)

  const failure = {
    code: 'invalid-result',
    message: 'Repair the result: missing section.',
  }

  const repairedRecord = promote(failActive(running, 1003, failure), 1004)

  const reviewContent = [
    '# Review',
    '',
    '## Findings',
    '',
    'Needs a guard clause.',
    '',
    'R'.repeat(9_000),
    '',
    'REVIEW_FULL_TAIL',
  ].join('\n')

  const reviewArtifact = {
    ...artifactFor('review', 'review.md', reviewContent, 'attempt-10', 1003),
    superseded: true,
    commitId: 'commit-previous',
  }

  const trigger = {
    stageId: 'brief',
    stageName: 'Brief',
    number: 1,
    state: 'failed',
    failureCode: 'invalid-result',
    summary: null,
    failureMessage: failure.message,
  }

  const prompt = buildPrompt(repairedRecord, [], {
    retryContext: {
      trigger,
      previousAttempts: [trigger],
      worktree: {
        branch: 'factory/run-1',
        baseCommit: 'base-commit',
        headCommit: 'c77c6c62',
      },
      immediateFeedback: failure.message,
      priorEvidence: [{ ref: reviewArtifact, content: reviewContent }],
      notes: ['A missing artifact was omitted.'],
    },
  })

  assert.ok(prompt.includes('# Attempt context'))
  assert.ok(prompt.includes('This is attempt 2 of 3 for Brief (brief).'))
  assert.ok(prompt.includes(`Attempt 1 failed (invalid-result): ${failure.message}`))
  assert.ok(prompt.includes(`- brief #1: failed (invalid-result) — ${failure.message}`))
  assert.ok(prompt.includes('- Branch: factory/run-1'))
  assert.ok(prompt.includes('- Base commit: base-commit'))
  assert.ok(
    prompt.includes(
      '- Current HEAD: c77c6c62 (contains work committed by earlier attempts)',
    ),
  )
  assert.ok(prompt.includes('Run `git status --short` and `git log --oneline base-commit..HEAD`'))
  assert.ok(prompt.includes('A missing artifact was omitted.'))
  assert.ok(prompt.includes(`## Immediate feedback\n\n${failure.message}`))
  assert.ok(prompt.includes('# Prior attempt evidence (context only)'))
  assert.ok(prompt.includes('They are NOT accepted inputs and cannot satisfy this stage\'s gates.'))
  assert.ok(prompt.includes(`## review.md (sha256: ${reviewArtifact.sha256}, ${reviewArtifact.bytes} bytes)`))
  assert.ok(prompt.includes('REVIEW_FULL_TAIL'))
  assert.ok(prompt.includes('# Retry reminder'))
  assert.equal(prompt.includes('# Repair feedback'), false)

  const identity = prompt.indexOf('# Run identity')
  const context = prompt.indexOf('# Attempt context')
  const workItem = prompt.indexOf('# Work item prompt')
  const accepted = prompt.indexOf('# Accepted input artifacts')
  const evidence = prompt.indexOf('# Prior attempt evidence (context only)')
  const outputs = prompt.indexOf('# Required outputs')
  const reminder = prompt.indexOf('# Retry reminder')

  assert.ok(identity < context && context < workItem)
  assert.ok(accepted < evidence && evidence < outputs)
  assert.ok(reminder > prompt.indexOf('# Structured result'))
})

test('retry prior evidence is bounded, marked, and deterministic', () => {
  const running = start(1000)
  const reviewContent = 'r'.repeat(50_000)
  const implementationContent = `${'i'.repeat(30_000)}IMPL_TAIL`

  const reviewArtifact = {
    ...artifactFor('review', 'review.md', reviewContent, 'attempt-8', 1003),
    superseded: true,
  }

  const implementationArtifact = {
    ...artifactFor('implement', 'implementation.md', implementationContent, 'attempt-8', 1004),
    superseded: true,
  }

  const retryContext = {
    trigger: null,
    previousAttempts: [],
    worktree: null,
    immediateFeedback: null,
    priorEvidence: [
      { ref: reviewArtifact, content: reviewContent },
      { ref: implementationArtifact, content: implementationContent },
    ],
    notes: [],
  }

  const prompt = buildPrompt(running, [], { retryContext })

  assert.equal(MAX_PROMPT_RETRY_EVIDENCE_CHARS, 64_000)
  assert.ok(prompt.includes('r'.repeat(50_000)))
  assert.ok(prompt.includes('i'.repeat(14_000)))
  assert.equal(prompt.includes('IMPL_TAIL'), false)
  assert.ok(
    prompt.includes(
      'This artifact is truncated because the 64000-character prior-evidence budget allows only the first 14000 of 30009 characters.',
    ),
  )
  assert.equal(buildPrompt(running, [], { retryContext }), prompt)
})

test('retry context degrades with notes when worktree and evidence are unavailable', () => {
  const running = start(1000)

  const prompt = buildPrompt(running, [], {
    retryContext: {
      trigger: null,
      previousAttempts: [],
      worktree: null,
      immediateFeedback: null,
      priorEvidence: [],
      notes: ['Previous artifact "review.md" could not be loaded for retry context and was omitted.'],
    },
  })

  assert.ok(prompt.includes('# Attempt context'))
  assert.ok(prompt.includes('No failed earlier attempt is recorded for this retry.'))
  assert.ok(prompt.includes('No run worktree state is recorded for this attempt.'))
  assert.ok(prompt.includes('No prior accepted artifacts from earlier attempts are available'))
  assert.ok(prompt.includes('Previous artifact "review.md" could not be loaded'))
  assert.ok(prompt.includes('No explicit feedback was recorded for this retry.'))
})

test('the prompt bounds the run prompt and each input artifact', () => {
  assert.equal(MAX_RUN_PROMPT_CHARS, 16_000)
  assert.equal(MAX_PROMPT_ARTIFACT_BYTES, 65_536)

  const running = start(1000)
  const longPrompt = 'p'.repeat(16_000) + 'PROMPT_TAIL'
  const bounded = buildPrompt({ ...running, prompt: longPrompt })

  assert.ok(bounded.includes('p'.repeat(16_000)))
  assert.equal(bounded.includes('PROMPT_TAIL'), false)

  const emojiBounded = buildPrompt({ ...running, prompt: '😀'.repeat(16_000) + 'PROMPT_TAIL' })

  assert.ok(emojiBounded.includes('😀'.repeat(16_000)))
  assert.equal(emojiBounded.includes('PROMPT_TAIL'), false)

  const baseRef = artifactFor('brief', 'brief.md', 'x', 'attempt-0', 0)
  const hugeRef = { ...baseRef, bytes: 70_000, sha256: 'a'.repeat(64) }
  const hugePrompt = buildPrompt(running, [{ ref: hugeRef, content: 'x'.repeat(70_000) }])

  assert.ok(hugePrompt.includes(`## brief.md (sha256: ${'a'.repeat(64)}, 70000 bytes)`))
  assert.ok(hugePrompt.includes('x'.repeat(65_536)))
  assert.equal(hugePrompt.includes('x'.repeat(65_537)), false)

  const emojiRef = { ...baseRef, bytes: 80_000, sha256: 'b'.repeat(64) }

  const emojiInputPrompt = buildPrompt(running, [
    { ref: emojiRef, content: '😀'.repeat(20_000) },
  ])

  assert.ok(emojiInputPrompt.includes('😀'.repeat(16_384)))
  assert.equal(emojiInputPrompt.includes('😀'.repeat(16_385)), false)
})

test('prompt building is deterministic and does not mutate the record', () => {
  const record = start(1000)
  const snapshot = structuredClone(record)
  const first = buildPrompt(record)
  const second = buildPrompt(record)

  assert.equal(first, second)
  assert.deepEqual(record, snapshot)
  assert.ok(first.endsWith('\n'))
})

test('execution prompt and projection modules are pure relative-import modules', () => {
  const directory = fileURLToPath(new URL('../src/factory/execution/', import.meta.url))

  for (const file of ['prompt.ts', 'projection.ts']) {
    const source = readFileSync(join(directory, file), 'utf8')
    const specifiers = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map(match => match[1])

    for (const specifier of specifiers) {
      assert.ok(specifier.startsWith('.'), `${file} imports non-local module ${specifier}`)
    }

    assert.doesNotMatch(source, /@deepseek-ai\//, `${file} must not import DSH`)
    assert.doesNotMatch(source, /['"]react['"]/, `${file} must not import React`)
    assert.doesNotMatch(source, /['"]node:/, `${file} must not import Node modules`)
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file} must not use require`)
  }
})
