import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorktreeAdapter, GitCommandError } from '../src/host/worktree.ts'

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

async function makeRepo(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'factory-worktree-test-'))

  t.after(() => rm(dir, { recursive: true, force: true }))
  git(dir, 'init', '-q')

  if (options.identity !== false) {
    git(dir, 'config', 'user.email', 'test@example.com')
    git(dir, 'config', 'user.name', 'Test User')
  }

  await writeFile(join(dir, 'README.md'), 'hello\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'base commit')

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

test('inspect reports whether a path is a clean git work tree and its HEAD', async t => {
  const adapter = createWorktreeAdapter()
  const notRepo = await mkdtemp(join(tmpdir(), 'factory-not-repo-'))

  t.after(() => rm(notRepo, { recursive: true, force: true }))

  assert.deepEqual(await adapter.inspect(notRepo), {
    isRepository: false,
    clean: false,
    headCommit: null,
    repositoryRoot: null,
  })

  const { dir, base } = await makeRepo(t)

  assert.deepEqual(await adapter.inspect(dir), {
    isRepository: true,
    clean: true,
    headCommit: base,
    repositoryRoot: dir,
  })

  await writeFile(join(dir, 'untracked.txt'), 'dirty\n')

  const dirty = await adapter.inspect(dir)

  assert.equal(dirty.isRepository, true)
  assert.equal(dirty.clean, false)
})

test('create adds one linked worktree and a retained branch without dirtying the main tree', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  const binding = await adapter.create({
    workspacePath: dir,
    runId: 'run-abc-1',
    baseCommit: base,
  })

  assert.equal(binding.repositoryRoot, dir)
  assert.equal(binding.path, join(dir, '.agents', 'worktrees', 'run-abc-1'))
  assert.equal(binding.workspaceRoot, binding.path)
  assert.equal(binding.branch, 'factory/run-abc-1')
  assert.equal(binding.baseCommit, base)
  assert.equal(await exists(binding.path), true)
  assert.equal(git(binding.path, 'rev-parse', '--abbrev-ref', 'HEAD'), 'factory/run-abc-1')
  assert.equal(git(binding.path, 'rev-parse', 'HEAD'), base)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
  assert.equal(await readFile(join(dir, '.agents', 'worktrees', '.gitignore'), 'utf8'), '*\n')
})

test('commit captures every change on the branch and diff compares commits', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-commit-1', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'new feature\n')

  const committed = await adapter.commit({ binding, message: 'factory: implement' })

  assert.ok(committed.commitId)
  assert.notEqual(committed.commitId, base)
  assert.equal(git(binding.path, 'rev-parse', 'HEAD'), committed.commitId)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base, 'the base branch is never advanced')

  const diff = await adapter.diff({
    binding,
    fromCommit: base,
    toCommit: committed.commitId,
  })

  assert.match(diff, /feature\.txt/)
  assert.match(diff, /\+new feature/)

  const empty = await adapter.commit({ binding, message: 'factory: no changes' })

  assert.equal(empty.commitId, null)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('head reports the linked worktree HEAD, not the main repository, and null when unavailable', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-head-1', baseCommit: base })

  assert.equal(await adapter.head(binding), base)

  await writeFile(join(binding.path, 'feature.txt'), 'new feature\n')

  const committed = await adapter.commit({ binding, message: 'factory: implement' })

  assert.equal(await adapter.head(binding), committed.commitId)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base, 'the main repository HEAD is unchanged')
  assert.equal(
    await adapter.head({ ...binding, path: join(dir, 'missing-worktree') }),
    null,
  )
})

test('publish fast-forwards the starting branch and lands the run files in the main tree', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const branch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD')
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-publish-1', baseCommit: base })

  assert.equal(binding.targetBranch, branch)

  await mkdir(join(binding.path, 'docs'), { recursive: true })
  await writeFile(join(binding.path, 'docs', 'architecture.md'), '# Architecture\n\nReal deliverable.\n')

  const committed = await adapter.commit({ binding, message: 'factory: docs' })

  const result = await adapter.publish({
    binding,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.deepEqual(result, { status: 'published', branch, commitId: committed.commitId })
  assert.equal(git(dir, 'rev-parse', 'HEAD'), committed.commitId)
  assert.equal(
    await readFile(join(dir, 'docs', 'architecture.md'), 'utf8'),
    '# Architecture\n\nReal deliverable.\n',
  )
  assert.equal(await exists(binding.path), true, 'publishing keeps the worktree until cleanup')
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('publish refuses to fast-forward over uncommitted tracked changes', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-publish-dirty', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'feature\n')

  const committed = await adapter.commit({ binding, message: 'factory: feature' })

  await writeFile(join(dir, 'README.md'), 'local edit\n')

  const result = await adapter.publish({
    binding,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.equal(result.status, 'skipped')
  assert.match(result.reason, /uncommitted changes/)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base)
  assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), 'local edit\n')
})

test('publish refuses when the workspace branch moved after the run started', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-publish-moved', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'feature\n')

  const committed = await adapter.commit({ binding, message: 'factory: feature' })

  await writeFile(join(dir, 'manual.txt'), 'manual\n')
  git(dir, 'add', 'manual.txt')
  git(dir, 'commit', '-q', '-m', 'manual change')
  const manualHead = git(dir, 'rev-parse', 'HEAD')

  const result = await adapter.publish({
    binding,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.equal(result.status, 'skipped')
  assert.match(result.reason, /has moved/)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), manualHead)
  assert.equal(await exists(join(dir, 'feature.txt')), false)
})

test('publish creates the starting branch when the workspace started with no commits', async t => {
  const adapter = createWorktreeAdapter()
  const dir = await mkdtemp(join(tmpdir(), 'factory-publish-unborn-'))

  t.after(() => rm(dir, { recursive: true, force: true }))
  git(dir, 'init', '-q')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'Test User')
  await writeFile(join(dir, 'README.md'), 'hello\n')

  const base = await adapter.snapshot(dir)
  const branch = git(dir, 'symbolic-ref', '--short', 'HEAD')
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-publish-unborn', baseCommit: base })

  await writeFile(join(binding.path, 'docs.md'), '# Docs\n')

  const committed = await adapter.commit({ binding, message: 'factory: docs' })

  const result = await adapter.publish({
    binding,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.deepEqual(result, { status: 'published', branch, commitId: committed.commitId })
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), branch)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), committed.commitId)
  assert.equal(await readFile(join(dir, 'docs.md'), 'utf8'), '# Docs\n')
  assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), 'hello\n')
})

test('publish refuses an unborn-branch workspace whose files changed after the snapshot', async t => {
  const adapter = createWorktreeAdapter()
  const dir = await mkdtemp(join(tmpdir(), 'factory-publish-unborn-changed-'))

  t.after(() => rm(dir, { recursive: true, force: true }))
  git(dir, 'init', '-q')
  git(dir, 'config', 'user.email', 'test@example.com')
  git(dir, 'config', 'user.name', 'Test User')
  await writeFile(join(dir, 'README.md'), 'hello\n')

  const base = await adapter.snapshot(dir)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-publish-unborn-changed', baseCommit: base })

  await writeFile(join(binding.path, 'docs.md'), '# Docs\n')
  const committed = await adapter.commit({ binding, message: 'factory: docs' })

  await writeFile(join(dir, 'README.md'), 'user edit\n')

  const result = await adapter.publish({
    binding,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.equal(result.status, 'skipped')
  assert.match(result.reason, /differ from the run base/)
  assert.equal(await readFile(join(dir, 'README.md'), 'utf8'), 'user edit\n')
  assert.equal(await exists(join(dir, 'docs.md')), false)
})

test('commit falls back to a factory identity when the repository has none configured', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t, { identity: false })

  // Explicit empty local values defeat any global identity for this repository.
  git(dir, 'config', 'user.name', '')
  git(dir, 'config', 'user.email', '')

  const binding = await adapter.create({ workspacePath: dir, runId: 'run-id-1', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'no identity\n')

  const committed = await adapter.commit({ binding, message: 'factory: identity fallback' })

  assert.ok(committed.commitId)
  assert.equal(git(binding.path, 'log', '-1', '--format=%an'), 'Software Factory')
})

test('ensure reattaches a missing worktree from its retained branch and remove keeps the branch', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-ensure-1', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'kept\n')
  const committed = await adapter.commit({ binding, message: 'factory: implement' })

  await adapter.remove(binding)

  assert.equal(await exists(binding.path), false)
  assert.equal(git(dir, 'rev-parse', '--verify', `refs/heads/${binding.branch}`), committed.commitId)

  await adapter.ensure(binding)

  assert.equal(await exists(binding.path), true)
  assert.equal(git(binding.path, 'rev-parse', 'HEAD'), committed.commitId)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')

  await adapter.remove(binding)

  assert.equal(await exists(binding.path), false)
  assert.equal(git(dir, 'rev-parse', '--verify', `refs/heads/${binding.branch}`), committed.commitId)
})

test('ensure refuses to invent a worktree when its branch is gone', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-missing-1', baseCommit: base })

  git(dir, 'worktree', 'remove', binding.path)
  git(dir, 'branch', '-D', binding.branch)

  await assert.rejects(() => adapter.ensure(binding), /no longer exists/)

  assert.equal(await exists(binding.path), false)
})

test('remove refuses a dirty worktree without deleting it, then force is not needed once cleaned', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-dirty-1', baseCommit: base })

  await writeFile(join(binding.path, 'dirty.txt'), 'uncommitted\n')

  await assert.rejects(() => adapter.remove(binding), /worktree remove failed/)
  assert.equal(await exists(binding.path), true)

  await rm(join(binding.path, 'dirty.txt'))
  await adapter.remove(binding)

  assert.equal(await exists(binding.path), false)
})

test('create rejects unsafe run ids and non-repository workspaces', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  await assert.rejects(
    () => adapter.create({ workspacePath: dir, runId: '../escape', baseCommit: base }),
    /not a safe branch\/path segment/,
  )

  const notRepo = await mkdtemp(join(tmpdir(), 'factory-wt-not-repo-'))

  t.after(() => rm(notRepo, { recursive: true, force: true }))
  await mkdir(join(notRepo, 'nested'), { recursive: true })
  await assert.rejects(
    () => adapter.create({ workspacePath: notRepo, runId: 'run-x', baseCommit: base }),
    /not inside a git work tree/,
  )
})

test('ensure removes a stale plain directory inside the pool and reattaches the branch', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-stale-1', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'kept\n')
  const committed = await adapter.commit({ binding, message: 'factory: implement' })

  // Remove the linked checkout out from under git, then leave a plain dir there.
  await rm(binding.path, { recursive: true, force: true })
  await mkdir(binding.path, { recursive: true })
  await writeFile(join(binding.path, 'stale.txt'), 'not a worktree\n')

  await adapter.ensure(binding)

  assert.equal(git(binding.path, 'rev-parse', '--abbrev-ref', 'HEAD'), binding.branch)
  assert.equal(git(binding.path, 'rev-parse', 'HEAD'), committed.commitId)
  assert.equal(await exists(join(binding.path, 'stale.txt')), false)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('commit refuses to commit when the worktree is on the wrong branch', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-branch-1', baseCommit: base })

  git(binding.path, 'checkout', '-q', '-b', 'rogue')
  await writeFile(join(binding.path, 'rogue.txt'), 'rogue change\n')

  await assert.rejects(
    () => adapter.commit({ binding, message: 'factory: implement' }),
    /Refusing to commit.*not on branch "factory\/run-branch-1" \(found "rogue"\)/,
  )
  assert.equal(git(dir, 'rev-parse', 'refs/heads/factory/run-branch-1'), base)
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base, 'the main checkout is untouched')
})

test('force removal drops untracked verification output while keeping the branch', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-force-1', baseCommit: base })

  await writeFile(join(binding.path, 'generated.txt'), 'build output\n')

  await assert.rejects(() => adapter.remove(binding), /worktree remove failed/)
  await adapter.remove(binding, dir, { force: true })

  assert.equal(await exists(binding.path), false)
  assert.equal(git(dir, 'rev-parse', '--verify', `refs/heads/${binding.branch}`), base)
})

test('deleteBranch cleanup removes the start-only branch while normal removal keeps it', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  const kept = await adapter.create({ workspacePath: dir, runId: 'run-keep-1', baseCommit: base })

  await adapter.remove(kept)
  assert.equal(git(dir, 'rev-parse', '--verify', `refs/heads/${kept.branch}`), base)

  const discarded = await adapter.create({ workspacePath: dir, runId: 'run-drop-1', baseCommit: base })

  await adapter.remove(discarded, dir, { deleteBranch: true })

  assert.throws(() => git(dir, 'rev-parse', '--verify', `refs/heads/${discarded.branch}`))
})

test('a workspace subdirectory maps to the matching directory inside the worktree', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  await mkdir(join(dir, 'pkg'), { recursive: true })
  await writeFile(join(dir, 'pkg', 'app.txt'), 'app\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'add pkg')

  const baseWithPkg = git(dir, 'rev-parse', 'HEAD')
  const workspacePath = join(dir, 'pkg')

  const binding = await adapter.create({
    workspacePath,
    runId: 'run-subdir-1',
    baseCommit: baseWithPkg,
  })

  assert.equal(binding.repositoryRoot, dir)
  assert.equal(binding.path, join(dir, '.agents', 'worktrees', 'run-subdir-1'))
  assert.equal(binding.workspaceRoot, join(binding.path, 'pkg'))
  assert.equal(await exists(binding.workspaceRoot), true)

  await writeFile(join(binding.workspaceRoot, 'app.txt'), 'changed\n')
  const committed = await adapter.commit({ binding, message: 'factory: implement' })
  const diff = await adapter.diff({ binding, fromCommit: baseWithPkg, toCommit: committed.commitId })

  assert.match(diff, /pkg\/app\.txt/)
  assert.equal((await adapter.inspect(workspacePath)).clean, true)
  assert.equal(base !== baseWithPkg, true)
})

test('an existing pool .gitignore is repaired to ignore the worktrees', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  await mkdir(join(dir, '.agents', 'worktrees'), { recursive: true })
  await writeFile(join(dir, '.agents', 'worktrees', '.gitignore'), 'node_modules\n')

  await adapter.create({ workspacePath: dir, runId: 'run-ignore-1', baseCommit: base })

  const ignore = await readFile(join(dir, '.agents', 'worktrees', '.gitignore'), 'utf8')

  assert.match(ignore, /^\*$/m)
  assert.match(ignore, /node_modules/)
  assert.equal(git(dir, 'status', '--porcelain=v1', '--untracked-files=normal'), '')
})

test('task worktrees branch from the integration head, merge into the run branch, and reset', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-dag-1', baseCommit: base })

  const task1 = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-dag-1',
    taskId: 't1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: base,
  })

  const task2 = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-dag-1',
    taskId: 't2',
    attemptId: 'attempt-2',
    attemptNumber: 1,
    baseCommit: base,
  })

  assert.notEqual(task1.path, task2.path)
  assert.notEqual(task1.branch, task2.branch)
  assert.equal(task1.baseCommit, base)
  assert.equal(git(task1.path, 'rev-parse', 'HEAD'), base)
  assert.equal(await exists(run.path), true)

  await mkdir(join(task1.path, 'src', 'core'), { recursive: true })
  await writeFile(join(task1.path, 'src', 'core', 'a.js'), 'export const a = 1\n')
  const committed = await adapter.commit({ binding: task1, message: 'task t1' })

  assert.ok(committed.commitId)
  assert.deepEqual(
    await adapter.changedFiles({ binding: task1, fromCommit: base, toCommit: committed.commitId }),
    ['src/core/a.js'],
  )

  const merged = await adapter.merge({
    binding: run,
    branch: task1.branch,
    message: 'merge t1',
  })

  assert.equal(merged.status, 'merged')
  assert.notEqual(merged.commitId, base)
  assert.equal(git(run.path, 'rev-parse', 'HEAD'), merged.commitId)
  assert.equal(await readFile(join(run.path, 'src', 'core', 'a.js'), 'utf8'), 'export const a = 1\n')

  await adapter.reset({ binding: run, commitId: base })
  assert.equal(git(run.path, 'rev-parse', 'HEAD'), base)
  assert.equal(await exists(join(run.path, 'src', 'core', 'a.js')), false)

  // A second task sees the integration head as its base and merges on top of it.
  await mkdir(join(task2.path, 'src', 'ui'), { recursive: true })
  await writeFile(join(task2.path, 'src', 'ui', 'b.js'), 'export const b = 2\n')
  const second = await adapter.commit({ binding: task2, message: 'task t2' })
  const mergedSecond = await adapter.merge({ binding: run, branch: task2.branch, message: 'merge t2' })

  assert.equal(mergedSecond.status, 'merged')
  assert.equal(await readFile(join(run.path, 'src', 'ui', 'b.js'), 'utf8'), 'export const b = 2\n')
  assert.equal(git(run.path, 'rev-parse', '--abbrev-ref', 'HEAD'), 'factory/run-dag-1')
  assert.ok(second.commitId)
})

test('merging a conflicting task branch reports a conflict and leaves the run branch unchanged', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-dag-2', baseCommit: base })

  const task1 = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-dag-2',
    taskId: 't1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: base,
  })

  const task2 = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-dag-2',
    taskId: 't2',
    attemptId: 'attempt-2',
    attemptNumber: 1,
    baseCommit: base,
  })

  await writeFile(join(task1.path, 'README.md'), 'from task one\n')
  const first = await adapter.commit({ binding: task1, message: 'task one' })
  const firstMerge = await adapter.merge({ binding: run, branch: task1.branch, message: 'merge one' })

  assert.equal(firstMerge.status, 'merged')
  assert.ok(first.commitId)

  await writeFile(join(task2.path, 'README.md'), 'from task two\n')
  await adapter.commit({ binding: task2, message: 'task two' })

  const before = git(run.path, 'rev-parse', 'HEAD')
  const conflict = await adapter.merge({ binding: run, branch: task2.branch, message: 'merge two' })

  assert.equal(conflict.status, 'conflict')
  assert.match(conflict.message, /README\.md|merge/i)
  assert.equal(git(run.path, 'rev-parse', 'HEAD'), before)
  assert.equal(git(run.path, 'status', '--porcelain=v1', '--untracked-files=no'), '')
  assert.equal(await readFile(join(run.path, 'README.md'), 'utf8'), 'from task one\n')
})

test('changedFiles reports changed names exactly, without trimming or separator rewriting', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-paths-1', baseCommit: base })
  const oddNames = ['src\\escape.ts', '  spaced.ts', '   ']

  for (const name of oddNames) {
    await writeFile(join(binding.path, name), 'odd\n')
  }

  const committed = await adapter.commit({ binding, message: 'factory: odd names' })
  const names = await adapter.changedFiles({ binding, fromCommit: base, toCommit: committed.commitId })

  assert.deepEqual(new Set(names), new Set(oddNames))
})

test('task branches stay distinct for ids that clean to the same slug', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-slug-1', baseCommit: base })

  const first = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-slug-1',
    taskId: 'api/v1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: run.baseCommit,
  })

  const second = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-slug-1',
    taskId: 'api-v1',
    attemptId: 'attempt-2',
    attemptNumber: 1,
    baseCommit: run.baseCommit,
  })

  assert.notEqual(first.branch, second.branch)
  assert.notEqual(first.path, second.path)
})

test('an inherited GIT_DIR does not redirect git at another repository', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const elsewhere = await mkdtemp(join(tmpdir(), 'factory-git-dir-'))
  const previous = process.env.GIT_DIR

  process.env.GIT_DIR = elsewhere

  try {
    const inspected = await adapter.inspect(dir)

    assert.equal(inspected.isRepository, true)
    assert.equal(inspected.headCommit, base)
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR
    else process.env.GIT_DIR = previous

    await rm(elsewhere, { recursive: true, force: true })
  }
})

test('a workspace subdirectory named ..cache is not treated as parent traversal', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const nested = join(dir, '..cache')

  await mkdir(nested, { recursive: true })
  await writeFile(join(nested, 'app.js'), 'export {}\n')
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'nested workspace')
  const head = git(dir, 'rev-parse', 'HEAD')

  const run = await adapter.create({ workspacePath: nested, runId: 'run-cache-1', baseCommit: head })

  const task = await adapter.createTask({
    workspacePath: nested,
    runId: 'run-cache-1',
    taskId: 't1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: run.baseCommit ?? head,
  })

  assert.equal(task.workspaceRoot, join(task.path, '..cache'))
  assert.equal(await exists(task.workspaceRoot), true)
  assert.ok(base.length > 0)
})

test('snapshot excludes plugin runtime paths but keeps the user-owned project config', async t => {
  const adapter = createWorktreeAdapter()
  const { dir } = await makeRepo(t)

  await mkdir(join(dir, '.factory', 'runs', 'run-old'), { recursive: true })
  await writeFile(join(dir, '.factory', 'config.json'), '{"schemaVersion":1,"verify":[]}\n')
  await writeFile(join(dir, '.factory', 'runs', 'run-old', 'manifest.json'), '{}\n')
  await mkdir(join(dir, '.agents', 'worktrees', 'old-run'), { recursive: true })
  await writeFile(join(dir, '.agents', 'worktrees', 'old-run', 'file.txt'), 'runtime\n')

  const snapshot = await adapter.snapshot(dir)
  const names = git(dir, 'ls-tree', '-r', '--name-only', snapshot).split('\n')

  assert.equal(names.includes('.factory/config.json'), true, 'the user-owned config is snapshotted')
  assert.equal(names.some(name => name.startsWith('.factory/runs/')), false)
  assert.equal(names.some(name => name.startsWith('.agents/worktrees/')), false)
})

test('diff and changedFiles ignore configured external diff drivers and textconv', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)

  git(dir, 'config', 'diff.external', '/bin/false')
  await writeFile(join(dir, '.gitattributes'), '*.txt diff=slow\n')
  git(dir, 'config', 'diff.slow.textconv', '/bin/false')
  await writeFile(join(dir, 'large.txt'), `${'x'.repeat(2 * 1024 * 1024)}\n`)
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', 'large change')
  const head = git(dir, 'rev-parse', 'HEAD')
  const binding = await adapter.create({ workspacePath: dir, runId: 'run-diff-large', baseCommit: base })

  const diff = await adapter.diff({ binding, fromCommit: base, toCommit: head })
  assert.ok(diff.length > 1024 * 1024, 'the large diff is captured with a generous buffer')

  const changed = await adapter.changedFiles({ binding, fromCommit: base, toCommit: head })
  assert.deepEqual(new Set(changed), new Set(['.gitattributes', 'large.txt']))
})

test('a failed merge that is not a conflict throws a typed error and leaves the integration branch clean', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-merge-typed', baseCommit: base })

  const task = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-merge-typed',
    taskId: 't1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: base,
  })

  await writeFile(join(task.path, 'blocked.txt'), 'from task\n')
  await adapter.commit({ binding: task, message: 'task adds a file' })
  // The untracked file in the integration worktree makes git refuse the merge
  // before it starts, which is not a content conflict.
  await writeFile(join(run.path, 'blocked.txt'), 'local untracked\n')
  const before = git(run.path, 'rev-parse', 'HEAD')

  await assert.rejects(
    adapter.merge({ binding: run, branch: task.branch, message: 'merge task' }),
    error => error instanceof GitCommandError && error.operation === 'merge' && error.exitCode !== 0,
  )
  assert.equal(git(run.path, 'rev-parse', 'HEAD'), before)
  assert.equal(git(run.path, 'status', '--porcelain=v1', '--untracked-files=no'), '')
})

test('ensure refuses to delete a stale worktree directory when its branch is gone', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-ensure-gone', baseCommit: base })

  await adapter.remove(run, dir)
  git(dir, 'branch', '-D', run.branch)
  await mkdir(run.path, { recursive: true })
  await writeFile(join(run.path, 'keep.txt'), 'keep\n')

  await assert.rejects(adapter.ensure(run, dir), /no longer exists/)
  assert.equal(await exists(join(run.path, 'keep.txt')), true, 'the stale directory is not destroyed')
})

test('remove and reset refuse a directory or branch they do not own', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const run = await adapter.create({ workspacePath: dir, runId: 'run-guard-1', baseCommit: base })

  const task = await adapter.createTask({
    workspacePath: dir,
    runId: 'run-guard-1',
    taskId: 't1',
    attemptId: 'attempt-1',
    attemptNumber: 1,
    baseCommit: base,
  })

  git(task.path, 'checkout', '--detach')

  await assert.rejects(adapter.remove(task, dir), /not the worktree for branch/)
  assert.equal(await exists(task.path), true)

  const head = git(run.path, 'rev-parse', 'HEAD')

  git(run.path, 'checkout', '--detach')

  await assert.rejects(adapter.reset({ binding: run, commitId: base }), /Refusing to reset/)
  assert.equal(git(run.path, 'rev-parse', 'HEAD'), head)
})

test('publish reports a snapshot start accurately instead of claiming the branch moved', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const originalBranch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD')

  await writeFile(join(dir, 'README.md'), 'dirty before the run\n')
  const snapshot = await adapter.snapshot(dir)

  // The user discards the dirty change after the snapshot, so the starting
  // branch still points at the snapshot's parent (it did not move).
  git(dir, 'checkout', '--', 'README.md')
  assert.equal(git(dir, 'rev-parse', 'HEAD'), base)

  const run = await adapter.create({
    workspacePath: dir,
    runId: 'run-snapshot-publish',
    baseCommit: snapshot,
    snapshot: true,
  })

  assert.equal(run.startedFromSnapshot, true)

  await writeFile(join(run.path, 'feature.txt'), 'feature\n')
  const committed = await adapter.commit({ binding: run, message: 'run change' })

  const result = await adapter.publish({
    binding: run,
    workspacePath: dir,
    commitId: committed.commitId,
  })

  assert.equal(result.status, 'skipped')
  assert.match(result.reason, /snapshot/i)
  assert.equal(/has moved/.test(result.reason), false)
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), originalBranch)
})

test('host commits run repo hooks by default and skip them only when the project opts out', async t => {
  const adapter = createWorktreeAdapter()
  const { dir, base } = await makeRepo(t)
  const hookPath = join(dir, '.git', 'hooks', 'pre-commit')

  await writeFile(hookPath, '#!/bin/sh\nexit 1\n')
  await chmod(hookPath, 0o755)

  const binding = await adapter.create({ workspacePath: dir, runId: 'run-hooks-1', baseCommit: base })

  await writeFile(join(binding.path, 'feature.txt'), 'feature\n')

  await assert.rejects(
    adapter.commit({ binding, message: 'hooks run by default' }),
    error => error instanceof GitCommandError,
  )

  const committed = await adapter.commit({ binding, message: 'skip hooks', skipHooks: true })

  assert.ok(committed.commitId)
})
