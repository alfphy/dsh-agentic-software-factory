import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEGACY_RUN_STORAGE_PREFIX,
  legacyRunCountFromRaw,
  legacyRunStorageKey,
  readLegacyRunCount,
} from '../src/ui/run/legacyRunStorage.ts'
import {
  FACTORY_RUN_STORAGE_PREFIX,
  runStorageKey,
} from '../src/ui/run/browserRunRepository.ts'

/** Storage stand-in that records reads and fails on any write attempt. */
function readOnlyStorage(entries) {
  const values = new Map(Object.entries(entries))
  const calls = []

  return {
    calls,
    storage: {
      getItem(key) {
        calls.push(['getItem', key])

        return values.get(key) ?? null
      },
      setItem(key) {
        calls.push(['setItem', key])
        throw new Error('legacy run storage must never be written')
      },
      removeItem(key) {
        calls.push(['removeItem', key])
        throw new Error('legacy run storage must never be written')
      },
    },
  }
}

test('legacy run keys keep the v1 storage format and share it with the preserved repository', () => {
  assert.equal(LEGACY_RUN_STORAGE_PREFIX, 'dsh-agentic-software-factory.runs')
  assert.equal(FACTORY_RUN_STORAGE_PREFIX, LEGACY_RUN_STORAGE_PREFIX)
  assert.equal(legacyRunStorageKey('ws-1'), 'dsh-agentic-software-factory.runs.ws-1')
  assert.equal(legacyRunStorageKey('  ws-1  '), 'dsh-agentic-software-factory.runs.ws-1')
  assert.equal(runStorageKey('ws-1'), legacyRunStorageKey('ws-1'))
})

test('raw v1 run counts accept only a JSON array of records', () => {
  assert.equal(legacyRunCountFromRaw(null), 0)
  assert.equal(legacyRunCountFromRaw(undefined), 0)
  assert.equal(legacyRunCountFromRaw(''), 0)
  assert.equal(legacyRunCountFromRaw('[]'), 0)
  assert.equal(legacyRunCountFromRaw(JSON.stringify([{ id: 'run-1' }, { id: 'run-2' }])), 2)
  assert.equal(legacyRunCountFromRaw(JSON.stringify([{ id: 'run-1', future: true }, null, 7])), 3)
  assert.equal(legacyRunCountFromRaw('{"runs":[{},{}]}'), 0, 'an object is not a v1 list')
  assert.equal(legacyRunCountFromRaw('"run-1"'), 0)
  assert.equal(legacyRunCountFromRaw('not json'), 0)
  assert.equal(legacyRunCountFromRaw('{'), 0)
})

test('reading the legacy count is workspace-scoped and never writes', () => {
  const records = JSON.stringify([{ id: 'run-work-item-1-1' }, { id: 'run-work-item-1-2' }])
  const key = legacyRunStorageKey('ws-1')

  const { calls, storage } = readOnlyStorage({
    [key]: records,
    [legacyRunStorageKey('ws-2')]: JSON.stringify([{ id: 'run-other' }]),
  })

  assert.equal(readLegacyRunCount('ws-1', storage), 2)
  assert.equal(readLegacyRunCount('ws-2', storage), 1)
  assert.equal(readLegacyRunCount('ws-3', storage), 0)
  assert.equal(readLegacyRunCount('ws-1', null), 0)
  assert.deepEqual(
    calls.map(([method]) => method),
    ['getItem', 'getItem', 'getItem'],
    'the count reads storage and never writes it',
  )
  assert.deepEqual(calls.map(([, readKey]) => readKey), [key, legacyRunStorageKey('ws-2'), legacyRunStorageKey('ws-3')])
})

test('an unreadable legacy value or denied storage counts as no preserved runs', () => {
  const { storage } = readOnlyStorage({ [legacyRunStorageKey('ws-1')]: '{broken' })

  assert.equal(readLegacyRunCount('ws-1', storage), 0)

  const denied = {
    getItem() {
      throw new Error('storage denied')
    },
  }

  assert.equal(readLegacyRunCount('ws-1', denied), 0)

  const { calls, storage: writable } = readOnlyStorage({})
  const empty = readOnlyStorage({ [legacyRunStorageKey('ws-1')]: '[]' })

  assert.equal(readLegacyRunCount('ws-1', empty.storage), 0)
  assert.equal(readLegacyRunCount('ws-1', writable), 0)
  assert.equal(calls.some(([method]) => method !== 'getItem'), false)
})
