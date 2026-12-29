import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectStore, factoryProjectForWorkspace } from '../src/factory/project/index.ts'
import {
  createBrowserProjectRepository,
  FACTORY_PROJECT_STORAGE_KEY,
} from '../src/ui/project/browserProjectRepository.ts'

function makeRepository(initial = null) {
  const state = { project: initial, saves: [], loadCalls: 0 }

  return {
    state,
    repository: {
      load() {
        state.loadCalls += 1

        return state.project
      },
      save(project) {
        state.project = project
        state.saves.push(project)
      },
    },
  }
}

test('factory projects trim and validate the workspace id', () => {
  assert.deepEqual(factoryProjectForWorkspace('  ws-1  '), { workspaceId: 'ws-1' })
  assert.throws(() => factoryProjectForWorkspace('   '), RangeError)
})

test('project store loads, connects, persists, and notifies', () => {
  const { repository, state } = makeRepository({ workspaceId: 'ws-initial' })
  const store = createProjectStore(repository)

  assert.deepEqual(store.getSnapshot(), { project: { workspaceId: 'ws-initial' } })
  assert.equal(state.loadCalls, 1)
  assert.equal(store.getSnapshot(), store.getSnapshot(), 'snapshot stays referentially stable')

  let notifications = 0

  const unsubscribe = store.subscribe(() => {
    notifications += 1
  })

  store.connect('  ws-1  ')
  assert.deepEqual(store.getSnapshot().project, { workspaceId: 'ws-1' })
  assert.equal(notifications, 1)
  assert.deepEqual(state.saves.at(-1), { workspaceId: 'ws-1' })

  store.connect('ws-1')
  assert.equal(notifications, 1, 'connecting the same workspace is a no-op')

  store.disconnect()
  assert.equal(store.getSnapshot().project, null)
  assert.equal(notifications, 2)
  assert.equal(state.saves.at(-1), null)

  unsubscribe()
  store.connect('ws-2')
  assert.equal(notifications, 2)
})

test('invalid stored links and failing persistence do not break the store', () => {
  const loadedInvalid = createProjectStore({
    load: () => ({ workspaceId: '   ' }),
    save() {},
  })

  assert.equal(loadedInvalid.getSnapshot().project, null)

  const failing = createProjectStore({
    load() {
      throw new Error('storage denied')
    },
    save() {
      throw new Error('storage denied')
    },
  })

  assert.equal(failing.getSnapshot().project, null)
  failing.connect('ws-1')
  assert.deepEqual(failing.getSnapshot().project, { workspaceId: 'ws-1' })
})

test('browser repository stores only the workspace id', () => {
  const originalWindow = globalThis.window
  const values = new Map()
  globalThis.window = {
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  }

  try {
    const repository = createBrowserProjectRepository()
    assert.equal(repository.load(), null)
    repository.save({ workspaceId: 'ws-1' })
    assert.equal(values.get(FACTORY_PROJECT_STORAGE_KEY), 'ws-1')
    assert.deepEqual(repository.load(), { workspaceId: 'ws-1' })
    repository.save(null)
    assert.equal(values.has(FACTORY_PROJECT_STORAGE_KEY), false)
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = originalWindow
    }
  }
})
