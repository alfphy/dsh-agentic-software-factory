import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ExecutionEngine } from '../src/factory/execution/index.ts'
import { FULL_TEMPLATE_V4, LIGHT_TEMPLATE, LIGHT_TEMPLATE_V4 } from '../src/factory/workflow/index.ts'
import { createProjectConfigAdapter } from '../src/host/project-config.ts'
import { createWorktreeAdapter } from '../src/host/worktree.ts'
import {
  completedReviewFor,
  completedFor,
  createSetup,
  planAgentHandler,
  planBrief,
  startRequest,
  withPlanningStages,
} from './support/factory-test-kit.mjs'

const CONFIG = {
  schemaVersion: 1,
  verify: [{ id: 'tests', argv: ['npm', 'test'] }],
}

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

async function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), content)
  }
}

async function makeRepo(t, files) {
  const dir = await mkdtemp(join(tmpdir(), 'factory-v3-git-'))

  t.after(() => rm(dir, { recursive: true, force: true }))

  git(dir, 'init', '-q')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'Test User')
  await writeFiles(dir, files)
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'base')

  return { dir, base: git(dir, 'rev-parse', 'HEAD') }
}

async function exists(path) {
  try {
    await access(path)

    return true
  } catch {
    return false
  }
}

function engineFor(setup, workspacePath) {
  setup.workspaces.workspaces.set('ws-1', workspacePath)
  setup.ports.worktree = createWorktreeAdapter()
  setup.ports.config = createProjectConfigAdapter()

  return new ExecutionEngine({ ports: setup.ports, templates: [LIGHT_TEMPLATE] })
}

function implementWritesFile(setup, relative = 'feature.txt') {
  setup.agent.handler = withPlanningStages(input => {
    writeFileSync(join(input.cwd, relative), 'implemented\n')

    return {
      result: completedFor(input, [{ name: 'implementation.md', content: '# Implementation\n\nDone.' }], {
        summary: 'Implemented the change.',
      }),
    }
  })
}

test('a real-git Light run commits, captures the diff, publishes into the workspace, and keeps the branch', async t => {
  const { dir, base } = await makeRepo(t, {
    '.factory/config.json': JSON.stringify(CONFIG),
    'src/app.txt': 'initial\n',
  })

  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  const engine = engineFor(setup, dir)

  implementWritesFile(setup)

  const started = await engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.equal(record.worktree.repositoryRoot, dir)
  assert.equal(record.worktree.workspaceRoot, record.worktree.path)
  assert.equal(record.headCommit, git(dir, 'rev-parse', `refs/heads/${record.worktree.branch}`))
  assert.notEqual(record.headCommit, base)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), record.headCommit, 'the completed run fast-forwards the workspace')
  assert.equal(await exists(join(dir, 'feature.txt')), true, 'the delivered file exists in the workspace')
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '', 'the main tree stays clean')
  assert.equal(await exists(record.worktree.path), false, 'the completed run removes its worktree')
  assert.equal((await exists(join(dir, '.factory', 'config.json'))), true)

  const diff = record.artifacts.find(artifact => artifact.name === 'implement.diff')

  assert.ok(diff)
  assert.match(Buffer.from(await setup.artifacts.get(diff)).toString('utf8'), /feature\.txt/)
  assert.equal(setup.commands.calls[0].cwd, record.worktree.workspaceRoot)
  assert.equal(
    setup.agent.starts.find(start => start.stageId === 'implement').cwd,
    record.worktree.workspaceRoot,
  )
})

test('a real-git Full v4 run executes two same-role tasks, reviews with the reviewer role, and publishes', async t => {
  const { dir, base } = await makeRepo(t, {
    '.factory/config.json': JSON.stringify(CONFIG),
    'src/shared.txt': 'initial\n',
  })

  const setup = createSetup({ templates: [FULL_TEMPLATE_V4] })

  setup.workspaces.workspaces.set('ws-1', dir)
  setup.ports.worktree = createWorktreeAdapter()
  setup.ports.config = createProjectConfigAdapter()

  const engine = new ExecutionEngine({ ports: setup.ports, templates: [FULL_TEMPLATE_V4] })

  const planGraph = {
    tasks: [
      {
        id: 't1',
        title: 'One',
        description: 'Write one file.',
        dependsOn: [],
        writeScope: ['src/one/**'],
        acceptance: ['one exists'],
        checks: ['tests'],
        role: 'core',
      },
      {
        id: 't2',
        title: 'Two',
        description: 'Write two file.',
        dependsOn: [],
        writeScope: ['src/two/**'],
        acceptance: ['two exists'],
        checks: [],
        role: 'core',
      },
    ],
    roles: [
      {
        id: 'core',
        name: 'Core Modeler',
        description: 'Writes implementation files.',
        preset: 'software-factory-implementer',
        instructions: 'Implement the assigned task.',
        capability: 'workspace',
      },
    ],
  }

  const planning = planAgentHandler()

  setup.agent.handler = input => {
    if (['brief', 'requirement', 'design'].includes(input.stageId)) return planning(input)

    if (input.stageId === 'plan') {
      const properties = input.outputSchema.properties

      return {
        result: {
          stopReason: 'completed',
          structured: {
            runId: properties.runId.const,
            stageId: properties.stageId.const,
            attemptId: properties.attemptId.const,
            producerStatus: 'completed',
            summary: 'Plan graph ready.',
            outputs: [{ name: 'plan.md', content: '# Plan\n\nTwo independent tasks.' }],
            plan: planGraph,
          },
        },
      }
    }

    if (input.stageId === 'review') {
      return { result: completedReviewFor(input, '# Review\n\nBoth files are correct.', 'pass') }
    }

    if (input.stageId === 'implement-t1') {
      mkdirSync(join(input.cwd, 'src', 'one'), { recursive: true })
      writeFileSync(join(input.cwd, 'src', 'one', 'a.js'), 'export const one = 1\n')
    } else if (input.stageId === 'implement-t2') {
      mkdirSync(join(input.cwd, 'src', 'two'), { recursive: true })
      writeFileSync(join(input.cwd, 'src', 'two', 'b.js'), 'export const two = 2\n')
    }

    return { result: { stopReason: 'completed', text: `Completed ${input.stageId}.` } }
  }

  const started = await engine.start(
    startRequest({ templateId: 'full', approvalMode: 'auto', prompt: 'Build two files.' }),
  )

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.templateVersion, 4)
  assert.equal(record.tasks.length, 2)
  assert.deepEqual(record.tasks.map(task => task.state), ['passed', 'passed'])
  assert.deepEqual(record.tasks.map(task => task.merge.state), ['merged', 'merged'])
  assert.equal(record.plan.graph.roles.some(profile => profile.id === 'reviewer'), false)

  const taskStarts = setup.agent.starts.filter(start => String(start.stageId).startsWith('implement-'))

  assert.equal(taskStarts.length, 2)
  assert.equal(taskStarts.every(start => start.rolePreset === 'software-factory-implementer'), true)
  assert.notEqual(taskStarts[0].cwd, taskStarts[1].cwd)

  const reviewStart = setup.agent.starts.find(start => start.stageId === 'review')

  assert.equal(reviewStart.rolePreset, 'software-factory-reviewer')
  assert.equal(setup.agent.starts.some(start => start.stageId === 'implement'), false)
  assert.equal(record.headCommit !== base, true)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), record.headCommit)
  assert.equal(await exists(join(dir, 'src', 'one', 'a.js')), true)
  assert.equal(await exists(join(dir, 'src', 'two', 'b.js')), true)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
  assert.equal(await exists(record.worktree.path), false)
})

test('an ignored .factory/config.json is not used as the run verification contract', async t => {
  const { dir } = await makeRepo(t, {
    '.gitignore': '.factory/config.json\n',
  })

  // The config exists in the main checkout but is ignored, so the run snapshot
  // does not contain it and the run has no verification commands.
  await writeFiles(dir, { '.factory/config.json': JSON.stringify(CONFIG) })

  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  const engine = engineFor(setup, dir)

  implementWritesFile(setup)

  const started = await engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.deepEqual(record.verification ?? [], [])
  assert.equal(setup.commands.calls.length, 0)
  assert.equal(await exists(join(dir, '.factory', 'config.json')), true)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('a fresh non-git workspace is initialized, snapshotted, and run', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-v3-fresh-'))

  t.after(() => rm(dir, { recursive: true, force: true }))

  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  const engine = engineFor(setup, dir)

  implementWritesFile(setup)

  const started = await engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.equal(git(dir, 'rev-parse', '--is-inside-work-tree'), 'true')
  assert.equal(record.worktree.repositoryRoot, dir)
  assert.equal(
    record.headCommit,
    git(dir, 'rev-parse', `refs/heads/${record.worktree.branch}`),
  )
  assert.equal(git(dir, 'rev-parse', 'HEAD'), record.headCommit)
  assert.equal(await exists(record.worktree.path), false, 'a completed run removes its worktree')
  assert.equal(
    await exists(join(dir, 'feature.txt')),
    true,
    'the completed run checks the new branch out into the fresh workspace',
  )
})

test('a dirty workspace is run from a snapshot without advancing the base branch', async t => {
  const { dir, base } = await makeRepo(t, {
    '.factory/config.json': JSON.stringify(CONFIG),
    'src/app.txt': 'initial\n',
  })

  await writeFiles(dir, { 'src/app.txt': 'work in progress\n' })

  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  const engine = engineFor(setup, dir)

  implementWritesFile(setup)

  const started = await engine.start(startRequest({ templateId: 'light', prompt: 'Build it.' }))

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.notEqual(record.worktree.baseCommit, base)
  assert.equal(
    git(dir, 'show', `${record.worktree.baseCommit}:src/app.txt`),
    'work in progress',
    'the run base captures the working tree',
  )
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base, 'the base branch is never advanced')
  assert.equal(
    git(dir, 'status', '--porcelain=v1', '--untracked-files=normal').trim(),
    'M src/app.txt',
    'the uncommitted work stays in the main working tree',
  )
})

test('a workspace subdirectory runs config, commands, and the implementer inside the matching worktree directory', async t => {
  const { dir } = await makeRepo(t, {
    'README.md': 'root\n',
    'pkg/.factory/config.json': JSON.stringify(CONFIG),
    'pkg/app.txt': 'pkg\n',
  })

  const workspacePath = join(dir, 'pkg')
  const setup = createSetup({ templates: [LIGHT_TEMPLATE] })
  const engine = engineFor(setup, workspacePath)

  implementWritesFile(setup)

  const started = await engine.start(startRequest({ templateId: 'light', prompt: 'Build pkg.' }))

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed')
  assert.equal(record.worktree.repositoryRoot, dir)
  assert.equal(record.worktree.path, join(dir, '.agents', 'worktrees', 'run-1'))
  assert.equal(record.worktree.workspaceRoot, join(record.worktree.path, 'pkg'))
  assert.equal(
    setup.agent.starts.find(start => start.stageId === 'implement').cwd,
    join(record.worktree.path, 'pkg'),
  )
  assert.equal(setup.commands.calls[0].cwd, join(record.worktree.path, 'pkg'))
  assert.equal(
    record.headCommit,
    git(dir, 'rev-parse', `refs/heads/${record.worktree.branch}`),
  )
  assert.equal(git(dir, 'rev-parse', 'HEAD'), record.headCommit)
  assert.equal(await exists(join(dir, 'pkg', 'feature.txt')), true)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('a real-git Light v4 run executes two same-role tasks in separate worktrees, merges, retests, and publishes', async t => {
  const { dir, base } = await makeRepo(t, {
    '.factory/config.json': JSON.stringify(CONFIG),
    'src/shared.txt': 'initial\n',
  })

  const setup = createSetup({ templates: [LIGHT_TEMPLATE_V4] })

  setup.workspaces.workspaces.set('ws-1', dir)
  setup.ports.worktree = createWorktreeAdapter()
  setup.ports.config = createProjectConfigAdapter()

  const engine = new ExecutionEngine({ ports: setup.ports, templates: [LIGHT_TEMPLATE_V4] })

  const planGraph = {
    tasks: [
      {
        id: 't1',
        title: 'One',
        description: 'Write one file.',
        dependsOn: [],
        writeScope: ['src/one/**'],
        acceptance: ['one exists'],
        checks: ['tests'],
        role: 'core',
      },
      {
        id: 't2',
        title: 'Two',
        description: 'Write two file.',
        dependsOn: [],
        writeScope: ['src/two/**'],
        acceptance: ['two exists'],
        checks: [],
        role: 'core',
      },
    ],
    roles: [
      {
        id: 'core',
        name: 'Core Modeler',
        description: 'Writes implementation files.',
        preset: 'software-factory-implementer',
        instructions: 'Implement the assigned task.',
        capability: 'workspace',
      },
    ],
  }

  setup.agent.handler = input => {
    if (input.stageId === 'brief') {
      return { result: completedFor(input, [{ name: 'brief.md', content: planBrief() }]) }
    }

    if (input.stageId === 'plan') {
      const properties = input.outputSchema.properties

      return {
        result: {
          stopReason: 'completed',
          structured: {
            runId: properties.runId.const,
            stageId: properties.stageId.const,
            attemptId: properties.attemptId.const,
            producerStatus: 'completed',
            summary: 'Plan graph ready.',
            outputs: [{ name: 'plan.md', content: '# Plan\n\nTwo independent tasks.' }],
            plan: planGraph,
          },
        },
      }
    }

    if (input.stageId === 'implement-t1') {
      mkdirSync(join(input.cwd, 'src', 'one'), { recursive: true })
      writeFileSync(join(input.cwd, 'src', 'one', 'a.js'), 'export const one = 1\n')
    } else {
      mkdirSync(join(input.cwd, 'src', 'two'), { recursive: true })
      writeFileSync(join(input.cwd, 'src', 'two', 'b.js'), 'export const two = 2\n')
    }

    return { result: { stopReason: 'completed', text: `Completed ${input.stageId}.` } }
  }

  const started = await engine.start(
    startRequest({ templateId: 'light', approvalMode: 'auto', prompt: 'Build two files.' }),
  )

  await engine.whenIdle()

  const record = await engine.get(started.id)

  assert.equal(record.state, 'completed', JSON.stringify(record.blocked))
  assert.equal(record.tasks.length, 2)
  assert.deepEqual(record.tasks.map(task => task.state), ['passed', 'passed'])
  assert.deepEqual(record.tasks.map(task => task.merge.state), ['merged', 'merged'])

  // Same role: two distinct subagents and two distinct worktrees/branches.
  const taskStarts = setup.agent.starts.filter(start => String(start.stageId).startsWith('implement-'))

  assert.equal(taskStarts.length, 2)
  assert.equal(taskStarts.every(start => start.rolePreset === 'software-factory-implementer'), true)
  assert.notEqual(taskStarts[0].attemptId, taskStarts[1].attemptId)
  assert.notEqual(taskStarts[0].cwd, taskStarts[1].cwd)

  // Task branches are distinct and retained; the run branch holds both merged files.
  const taskBranches = record.tasks.map(task => task.branch)

  assert.equal(new Set(taskBranches).size, 2)

  for (const task of record.tasks) {
    assert.equal(git(dir, 'rev-parse', '--verify', `refs/heads/${task.branch}`).length > 0, true)
  }

  assert.equal(record.headCommit !== base, true)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), record.headCommit, 'the completed Light v4 run publishes into the workspace')
  assert.equal(await exists(join(dir, 'src', 'one', 'a.js')), true)
  assert.equal(await exists(join(dir, 'src', 'two', 'b.js')), true)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
  assert.equal(await exists(record.worktree.path), false, 'the run worktree is removed after completion')

  for (const task of record.tasks) {
    assert.equal(await exists(task.worktree?.path ?? join(dir, 'missing')), false, 'task worktrees are removed')
  }

  // Combined verification ran for each merge plus the final Test stage.
  assert.equal(setup.commands.calls.filter(call => JSON.stringify(call.argv) === JSON.stringify(['npm', 'test'])).length >= 3, true)
})
