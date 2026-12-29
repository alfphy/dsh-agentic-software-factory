import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectStore } from '../src/factory/project/index.ts'
import { createWorkspaceStores } from '../src/ui/workspace/workspaceStores.ts'

function makeProjectStore(initial = null) {
  const state = { project: initial }

  return {
    state,
    store: createProjectStore({
      load: () => state.project,
      save: project => {
        state.project = project
      },
    }),
  }
}

function makeFactories() {
  const created = []
  const workItemData = new Map()

  return {
    created,
    workItemData,
    factories: {
      workItems(workspaceId) {
        created.push(['workItems', workspaceId])

        return {
          load: () => workItemData.get(workspaceId) ?? [],
          save: workItems => {
            workItemData.set(workspaceId, workItems)
          },
        }
      },
      hostRunClient() {
        const client = { id: `host-client-${created.length + 1}` }

        created.push(['hostRunClient'])

        return client
      },
    },
  }
}

test('workspace stores connect the work item store and host run client to the linked workspace', () => {
  const { store: projectStore } = makeProjectStore({ workspaceId: 'ws-1' })
  const { created, factories } = makeFactories()
  const stores = createWorkspaceStores(projectStore, factories)
  let notifications = 0

  stores.subscribe(() => {
    notifications += 1
  })

  const first = stores.getSnapshot()

  assert.equal(first.workspaceId, 'ws-1')
  assert.ok(first.workItemStore !== null)
  assert.ok(first.hostRunClient !== null)
  assert.equal('runStore' in first, false, 'the page no longer composes a browser-local run store')
  assert.deepEqual(created, [['workItems', 'ws-1'], ['hostRunClient']])
  assert.equal(stores.getSnapshot(), first, 'snapshot stays referentially stable')

  const workItem = first.workItemStore.add({ title: 'First workspace work item', description: 'Stored for ws-1' })

  assert.equal(first.workItemStore.getSnapshot().workItems[0].id, workItem.id)

  projectStore.connect('ws-2')

  const second = stores.getSnapshot()

  assert.equal(notifications, 1)
  assert.equal(second.workspaceId, 'ws-2')
  assert.notEqual(second.workItemStore, first.workItemStore)
  assert.notEqual(second.hostRunClient, first.hostRunClient)
  assert.equal(second.workItemStore.getSnapshot().workItems.length, 0, 'ws-2 does not see ws-1 work items')
  assert.deepEqual(created.slice(2), [['workItems', 'ws-2'], ['hostRunClient']])

  projectStore.disconnect()

  const disconnected = stores.getSnapshot()

  assert.equal(disconnected.workspaceId, null)
  assert.equal(disconnected.workItemStore, null)
  assert.equal(disconnected.hostRunClient, null)
  assert.equal(notifications, 2)

  projectStore.connect('ws-1')

  assert.equal(notifications, 3)
  assert.equal(stores.getSnapshot().workItemStore.getSnapshot().workItems.length, 1, 'ws-1 work items reload')
  assert.ok(stores.getSnapshot().hostRunClient !== null)
})

test('workspace stores start disconnected and dispose detaches from the project', () => {
  const { store: projectStore } = makeProjectStore()
  const { created, factories } = makeFactories()
  const stores = createWorkspaceStores(projectStore, factories)

  assert.deepEqual(stores.getSnapshot(), {
    workspaceId: null,
    workItemStore: null,
    hostRunClient: null,
  })
  assert.deepEqual(created, [])

  let notifications = 0

  stores.subscribe(() => {
    notifications += 1
  })

  projectStore.connect(' ws-1 ')

  assert.equal(stores.getSnapshot().workspaceId, 'ws-1')
  assert.equal(notifications, 1)
  assert.deepEqual(created, [['workItems', 'ws-1'], ['hostRunClient']])

  stores.dispose()

  assert.equal(stores.getSnapshot().workspaceId, null)
  assert.equal(notifications, 2)

  projectStore.connect('ws-2')

  assert.equal(notifications, 2, 'a disposed binding ignores later project changes')
  assert.equal(stores.getSnapshot().workspaceId, null)
  assert.equal(created.length, 2)
})
