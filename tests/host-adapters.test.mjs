import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  ArtifactAdapterError,
  MAX_ARTIFACT_READ_BYTES,
  createArtifactsAdapter,
} from '../src/host/artifacts.ts'
import { COMMAND_GRACE_MS, createCommandsAdapter } from '../src/host/commands.ts'
import { createClockAdapter } from '../src/host/clock.ts'
import { createHashAdapter, sha256Hex } from '../src/host/hash.ts'
import { createIdsAdapter } from '../src/host/ids.ts'
import { createWorkspacesAdapter } from '../src/host/workspaces.ts'

const encoder = new TextEncoder()
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function attachmentError(code, message) {
  const error = new Error(message)

  error.name = 'AttachmentError'
  error.code = code

  return error
}

function failingRead(error) {
  return {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          throw error
        },
      }
    },
  }
}

function emptyRead() {
  return {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          return { done: true, value: undefined }
        },
      }
    },
  }
}

function makeArtifactsContext(options = {}) {
  const calls = { fileHostPath: 0, readFileStream: [], saveFile: [] }
  const stored = new Map()

  const ctx = {
    attachments: {
      async saveFile(input) {
        calls.saveFile.push(input)

        if (options.saveFileError !== undefined) throw options.saveFileError

        const digest = sha256(input.data)
        const attachmentId = options.attachmentId ?? `sha256:${digest}`
        const bytes = options.bytes ?? input.data.byteLength

        stored.set(attachmentId, new Uint8Array(input.data))

        return { attachmentId, name: input.name, bytes }
      },
      readFileStream(ref) {
        calls.readFileStream.push(ref)

        if (options.read !== undefined) return options.read(ref)

        const data = stored.get(ref.attachmentId)

        return (async function* () {
          if (data === undefined) {
            throw attachmentError('ATTACHMENT_NOT_FOUND', 'File attachment object is missing.')
          }

          const chunkSize = options.chunkSize ?? 1024

          for (let offset = 0; offset < data.byteLength; offset += chunkSize) {
            yield data.slice(offset, offset + chunkSize)
          }
        })()
      },
      fileHostPath() {
        calls.fileHostPath += 1

        return '/host/paths/are/not/part/of/the-record'
      },
    },
  }

  return {
    ctx,
    calls,
    stored,
    adapter: createArtifactsAdapter(ctx),
  }
}

function makeCommandsContext(handleFactory) {
  const calls = { spawn: [] }

  const ctx = {
    subprocess: {
      spawn(spec) {
        calls.spawn.push(spec)

        return handleFactory(spec)
      },
    },
  }

  return { ctx, calls, adapter: createCommandsAdapter(ctx) }
}

function makeHandle(done, output = {}) {
  const stdoutText = output.stdout ?? ''
  const stderrText = output.stderr ?? ''

  return {
    stdin: undefined,
    stdout: undefined,
    stderr: undefined,
    control: undefined,
    collected: {
      stdout: {
        readFrom() {
          return { text: stdoutText, nextOffset: stdoutText.length, lossy: output.stdoutLossy ?? false }
        },
      },
      stderr: {
        readFrom() {
          return { text: stderrText, nextOffset: stderrText.length, lossy: output.stderrLossy ?? false }
        },
      },
    },
    done,
    terminate() {},
    async waitForExit() {
      return true
    },
  }
}

function makeCommandInput(overrides = {}) {
  return {
    argv: ['/bin/echo', 'hello; $(not-a-shell)'],
    cwd: '/workspace/demo',
    timeoutMs: 5000,
    maxOutputBytes: 1024,
    signal: new AbortController().signal,
    ...overrides,
  }
}

test('artifacts put saves exact UTF-8 bytes and verifies the content-addressed id', async () => {
  const harness = makeArtifactsContext()
  const content = 'Brief — café\nSecond line ✅\n'
  const result = await harness.adapter.put({ name: 'brief.md', content })
  const expectedBytes = encoder.encode(content)
  const expectedSha = sha256(expectedBytes)

  assert.deepEqual(result, {
    sha256: expectedSha,
    bytes: expectedBytes.byteLength,
    attachmentId: `sha256:${expectedSha}`,
  })
  assert.deepEqual(Object.keys(result).sort(), ['attachmentId', 'bytes', 'sha256'])
  assert.equal(harness.calls.saveFile.length, 1)
  assert.deepEqual(Object.keys(harness.calls.saveFile[0]).sort(), ['data', 'name'])
  assert.equal(harness.calls.saveFile[0].name, 'brief.md')
  assert.ok(harness.calls.saveFile[0].data instanceof Uint8Array)
  assert.deepEqual([...harness.calls.saveFile[0].data], [...expectedBytes])
  assert.equal(harness.calls.fileHostPath, 0)
  assert.equal(harness.calls.readFileStream.length, 0)
})

test('artifacts get consumes the complete stream and returns the stored bytes', async () => {
  const harness = makeArtifactsContext({ chunkSize: 5 })
  const content = '0123456789abcdef'
  const put = await harness.adapter.put({ name: 'design.md', content })

  const bytes = await harness.adapter.get({
    attachmentId: put.attachmentId,
    name: 'design.md',
    bytes: put.bytes,
  })

  assert.deepEqual([...bytes], [...encoder.encode(content)])
  assert.equal(harness.calls.readFileStream.length, 1)
  assert.deepEqual(harness.calls.readFileStream[0], {
    attachmentId: put.attachmentId,
    name: 'design.md',
    bytes: put.bytes,
  })
  assert.equal(harness.calls.fileHostPath, 0)
})

test('artifacts get consumes every chunk and waits for the end-of-stream check', async () => {
  const chunks = [encoder.encode('abc'), encoder.encode('defg'), encoder.encode('hi')]
  let completed = false
  let consumed = 0

  const harness = makeArtifactsContext({
    read() {
      return (async function* () {
        for (const chunk of chunks) {
          consumed += 1
          yield chunk
        }

        completed = true
      })()
    },
  })

  const bytes = await harness.adapter.get({ attachmentId: 'sha256:abc', name: 'x.md', bytes: 9 })

  assert.equal(consumed, 3)
  assert.equal(completed, true)
  assert.deepEqual([...bytes], [...encoder.encode('abcdefghi')])
})

test('artifacts get maps a missing attachment to a typed failure', async () => {
  const missing = attachmentError('ATTACHMENT_NOT_FOUND', 'File attachment object is missing.')

  const harness = makeArtifactsContext({
    read() {
      return failingRead(missing)
    },
  })

  await assert.rejects(
    () => harness.adapter.get({ attachmentId: 'sha256:missing', name: 'missing.md', bytes: 3 }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-not-found')
      assert.equal(error.cause, missing)

      return true
    },
  )
})

test('artifacts get maps an end-of-stream corrupt attachment to a typed failure', async () => {
  const corrupt = attachmentError('ATTACHMENT_CORRUPT', 'Stored file attachment failed integrity verification.')
  let completed = false

  const harness = makeArtifactsContext({
    read() {
      return (async function* () {
        yield encoder.encode('abc')

        completed = true
        throw corrupt
      })()
    },
  })

  await assert.rejects(
    () => harness.adapter.get({ attachmentId: 'sha256:corrupt', name: 'corrupt.md', bytes: 3 }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-corrupt')
      assert.equal(error.cause, corrupt)

      return true
    },
  )
  assert.equal(completed, true)
})

test('artifacts get maps an unknown read failure with its cause', async () => {
  const failure = new Error('disk exploded')

  const harness = makeArtifactsContext({
    read() {
      return failingRead(failure)
    },
  })

  await assert.rejects(
    () => harness.adapter.get({ attachmentId: 'sha256:x', name: 'x.md', bytes: 1 }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-read-failed')
      assert.equal(error.cause, failure)

      return true
    },
  )
})

test('artifacts get rejects a short stream as corrupt', async () => {
  const harness = makeArtifactsContext({
    read() {
      return (async function* () {
        yield encoder.encode('abc')
      })()
    },
  })

  await assert.rejects(
    () => harness.adapter.get({ attachmentId: 'sha256:short', name: 'short.md', bytes: 4 }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-corrupt')

      return true
    },
  )
})

test('artifacts get refuses a blob beyond the bounded read size', async () => {
  let readCalls = 0

  const harness = makeArtifactsContext({
    read() {
      readCalls += 1

      return emptyRead()
    },
  })

  await assert.rejects(
    () => harness.adapter.get({
      attachmentId: 'sha256:big',
      name: 'big.md',
      bytes: MAX_ARTIFACT_READ_BYTES + 1,
    }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-too-large')

      return true
    },
  )
  assert.equal(readCalls, 0)
})

test('artifacts get bounds streamed bytes even when the ref is smaller', async () => {
  const harness = makeArtifactsContext({
    read() {
      return (async function* () {
        yield new Uint8Array(MAX_ARTIFACT_READ_BYTES + 1)
      })()
    },
  })

  await assert.rejects(
    () => harness.adapter.get({ attachmentId: 'sha256:big', name: 'big.md', bytes: 1 }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-too-large')

      return true
    },
  )
})

test('artifacts put rejects a store id that does not match the SHA-256 digest', async () => {
  const harness = makeArtifactsContext({ attachmentId: `sha256:${'0'.repeat(64)}` })

  await assert.rejects(
    () => harness.adapter.put({ name: 'brief.md', content: 'content' }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-hash-mismatch')

      return true
    },
  )
})

test('artifacts put rejects a store byte count that does not match the UTF-8 bytes', async () => {
  const harness = makeArtifactsContext({ bytes: 1 })

  await assert.rejects(
    () => harness.adapter.put({ name: 'brief.md', content: 'content' }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-hash-mismatch')

      return true
    },
  )
})

test('artifacts put wraps a storage failure with its cause', async () => {
  const failure = attachmentError('ATTACHMENT_WRITE_FAILED', 'write failed')
  const harness = makeArtifactsContext({ saveFileError: failure })

  await assert.rejects(
    () => harness.adapter.put({ name: 'brief.md', content: 'content' }),
    error => {
      assert.ok(error instanceof ArtifactAdapterError)
      assert.equal(error.code, 'artifact-write-failed')
      assert.equal(error.cause, failure)

      return true
    },
  )
})

test('commands run spawns the declared argv directly with bounded collection', async () => {
  const harness = makeCommandsContext(() => makeHandle(
    Promise.resolve({ exitCode: 0, signal: null }),
    { stdout: 'ok\n', stderr: 'warn\n' },
  ))

  const input = makeCommandInput()
  const result = await harness.adapter.run(input)

  assert.deepEqual(result, {
    exitCode: 0,
    signal: null,
    timedOut: false,
    stdout: 'ok\n',
    stderr: 'warn\n',
    truncated: false,
  })
  assert.equal(harness.calls.spawn.length, 1)
  const spec = harness.calls.spawn[0]

  assert.deepEqual(Object.keys(spec).sort(), ['argv', 'cwd', 'graceMs', 'signal', 'stdio'])
  assert.deepEqual(spec.argv, input.argv)
  assert.notEqual(spec.argv, input.argv)
  assert.equal(spec.cwd, '/workspace/demo')
  assert.equal(spec.graceMs, COMMAND_GRACE_MS)
  assert.ok(Number.isFinite(spec.graceMs) && spec.graceMs > 0)
  assert.deepEqual(Object.keys(spec.stdio).sort(), ['stderr', 'stdin', 'stdout'])
  assert.equal(spec.stdio.stdin, 'ignore')
  assert.deepEqual(spec.stdio.stdout, { maxBytes: 1024 })
  assert.deepEqual(spec.stdio.stderr, { maxBytes: 1024 })
  assert.ok(spec.signal instanceof AbortSignal)
  assert.equal(Object.hasOwn(spec, 'env'), false)
  assert.equal(Object.hasOwn(spec, 'shell'), false)
})

test('commands run reports a non-zero exit code without a spawn error', async () => {
  const harness = makeCommandsContext(() => makeHandle(Promise.resolve({ exitCode: 3, signal: null })))
  const result = await harness.adapter.run(makeCommandInput())

  assert.equal(result.exitCode, 3)
  assert.equal(result.signal, null)
  assert.equal(result.timedOut, false)
  assert.equal(Object.hasOwn(result, 'spawnError'), false)
})

test('commands run reports collected tails and truncation from both streams', async () => {
  const harness = makeCommandsContext(() => makeHandle(
    Promise.resolve({ exitCode: 0, signal: null }),
    { stdout: 'tail-out', stderr: 'tail-err', stderrLossy: true },
  ))

  const result = await harness.adapter.run(makeCommandInput())

  assert.equal(result.stdout, 'tail-out')
  assert.equal(result.stderr, 'tail-err')
  assert.equal(result.truncated, true)
})

test('commands run passes caller cancellation through and reports the terminating signal', async () => {
  const controller = new AbortController()
  let resolveDone

  const done = new Promise(resolve => {
    resolveDone = resolve
  })

  const harness = makeCommandsContext((spec) => {
    spec.signal.addEventListener('abort', () => resolveDone({ exitCode: null, signal: 'SIGTERM' }), { once: true })

    return makeHandle(done, { stdout: 'partial' })
  })

  const run = harness.adapter.run(makeCommandInput({ signal: controller.signal }))

  controller.abort()
  const result = await run

  assert.equal(result.exitCode, null)
  assert.equal(result.signal, 'SIGTERM')
  assert.equal(result.timedOut, false)
  assert.equal(result.stdout, 'partial')
  assert.equal(harness.calls.spawn[0].signal.aborted, true)
})

test('commands run times the command out and classifies it as timedOut', async () => {
  let resolveDone

  const done = new Promise(resolve => {
    resolveDone = resolve
  })

  const harness = makeCommandsContext((spec) => {
    spec.signal.addEventListener('abort', () => resolveDone({ exitCode: null, signal: 'SIGKILL' }), { once: true })

    return makeHandle(done)
  })

  const result = await harness.adapter.run(makeCommandInput({ timeoutMs: 20 }))

  assert.equal(result.timedOut, true)
  assert.equal(result.exitCode, null)
  assert.equal(result.signal, 'SIGKILL')
  assert.equal(harness.calls.spawn[0].signal.aborted, true)
})

test('commands run classifies a synchronous spawn failure', async () => {
  const failure = new Error('spawn /missing ENOENT')

  const harness = makeCommandsContext(() => {
    throw failure
  })

  const result = await harness.adapter.run(makeCommandInput())

  assert.equal(result.exitCode, null)
  assert.equal(result.signal, null)
  assert.equal(result.timedOut, false)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr, '')
  assert.equal(result.truncated, false)
  assert.match(result.spawnError, /ENOENT/)
  assert.equal(harness.calls.spawn.length, 1)
})

test('commands run classifies a rejected subprocess outcome as a spawn failure', async () => {
  const harness = makeCommandsContext(() => makeHandle(
    Promise.reject(new Error('provider failed')),
    { stdout: 'before-failure' },
  ))

  const result = await harness.adapter.run(makeCommandInput())

  assert.match(result.spawnError, /provider failed/)
  assert.equal(result.exitCode, null)
  assert.equal(result.timedOut, false)
  assert.equal(result.stdout, 'before-failure')
})

test('commands run refuses invalid argv or limits without spawning', async () => {
  const harness = makeCommandsContext(() => makeHandle(Promise.resolve({ exitCode: 0, signal: null })))
  const empty = await harness.adapter.run(makeCommandInput({ argv: [] }))
  const badTimeout = await harness.adapter.run(makeCommandInput({ timeoutMs: 0 }))
  const badLimit = await harness.adapter.run(makeCommandInput({ maxOutputBytes: -1 }))

  assert.match(empty.spawnError, /argv/)
  assert.match(badTimeout.spawnError, /timeout/)
  assert.match(badLimit.spawnError, /output limit/)
  assert.equal(harness.calls.spawn.length, 0)
})

test('commands run classifies a pre-aborted caller signal as a spawn failure', async () => {
  const controller = new AbortController()
  controller.abort()

  const harness = makeCommandsContext((spec) => {
    if (spec.signal.aborted) throw new Error('signal is aborted')

    return makeHandle(Promise.resolve({ exitCode: 0, signal: null }))
  })

  const result = await harness.adapter.run(makeCommandInput({ signal: controller.signal }))

  assert.match(result.spawnError, /aborted/)
  assert.equal(result.timedOut, false)
  assert.equal(harness.calls.spawn.length, 1)
})

test('clock adapter reads system time and runs or cancels system timers', async () => {
  const clock = createClockAdapter()
  const before = Date.now()
  const now = clock.now()
  const after = Date.now()

  assert.ok(now >= before && now <= after)

  let fired = 0

  await new Promise(resolve => {
    clock.setTimeout(() => {
      fired += 1
      resolve()
    }, 5)
  })
  assert.equal(fired, 1)

  let cancelled = 0

  const cancel = clock.setTimeout(() => {
    cancelled += 1
  }, 15)

  cancel()
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.equal(cancelled, 0)
})

test('hash adapter computes lowercase hex SHA-256 of bytes and UTF-8 strings', async () => {
  const adapter = createHashAdapter()
  const text = 'héllo — 世界\n'
  const bytes = encoder.encode(text)
  const expected = sha256(bytes)

  assert.equal(await adapter.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(await adapter.sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(await adapter.sha256Hex(text), expected)
  assert.equal(await adapter.sha256Hex(bytes), expected)
  assert.equal(await sha256Hex(bytes), expected)
  assert.match(await adapter.sha256Hex('abc'), /^[0-9a-f]{64}$/)
})

test('ids adapter mints prefixed UUIDs and a stable owner id', () => {
  const ids = createIdsAdapter()
  const runId = ids.nextRunId()
  const attemptId = ids.nextAttemptId()
  const sessionId = ids.nextRootSessionId()
  const owner = ids.owner()

  assert.match(runId, /^run-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(ids.nextRunId(), runId)
  assert.match(attemptId, /^attempt-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(ids.nextAttemptId(), attemptId)
  assert.match(sessionId, UUID_V4)
  assert.notEqual(ids.nextRootSessionId(), sessionId)
  assert.match(owner, /^owner-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(ids.owner(), owner)
  assert.notEqual(createIdsAdapter().owner(), owner)
})

test('workspace adapter resolves a path or null from the workspace registry', async () => {
  const requested = []
  const environmentRequests = []

  const ctx = {
    workspaceRegistry: {
      environments: {
        mainDirectory(environmentId) {
          environmentRequests.push(environmentId)

          return '/workspace/demo'
        },
      },
      get(id) {
        requested.push(id)

        if (id === 'ws-1') {
          return {
            id,
            defaultEnvironmentId: 'env-1',
            title: 'Demo',
            sessionIds: ['s-1'],
            createdAt: '2026-12-27T00:00:00.000Z',
            updatedAt: '2026-12-27T00:00:00.000Z',
          }
        }

        return undefined
      },
    },
  }

  const adapter = createWorkspacesAdapter(ctx)
  const found = await adapter.resolve('ws-1')
  const missing = await adapter.resolve('ws-missing')

  assert.deepEqual(found, { path: '/workspace/demo' })
  assert.deepEqual(Object.keys(found), ['path'])
  assert.equal(missing, null)
  assert.deepEqual(requested, ['ws-1', 'ws-missing'])
  assert.deepEqual(environmentRequests, ['env-1'])
})
