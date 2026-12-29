import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WorkItemValidationError,
  createWorkItem,
  createWorkItemStore,
  workItemDraftErrors,
  workItemIdForNumber,
  workItemInputFromDraft,
} from '../src/factory/work-item/index.ts'
import {
  createBrowserWorkItemRepository,
  legacyIssueStorageKey,
  workItemStorageKey,
} from '../src/ui/work-item/browserWorkItemRepository.ts'

function makeWorkItemRepository(initial = []) {
  const state = { workItems: initial, saves: [], loadCalls: 0 }

  return {
    state,
    repository: {
      load() {
        state.loadCalls += 1

        return state.workItems
      },
      save(workItems) {
        state.workItems = workItems
        state.saves.push(workItems)
      },
    },
  }
}

function installWindow() {
  const originalWindow = globalThis.window
  const values = new Map()

  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }

  globalThis.window = { localStorage }

  return {
    values,
    restore() {
      if (originalWindow === undefined) {
        delete globalThis.window
      } else {
        globalThis.window = originalWindow
      }
    },
  }
}

function workItemRecord(number, overrides = {}) {
  return {
    id: `work-item-${number}`,
    number,
    title: `Work item ${number}`,
    description: `Description ${number}`,
    createdAt: number * 10,
    ...overrides,
  }
}

test('work item drafts trim and validate both required fields', () => {
  assert.deepEqual(workItemInputFromDraft({ title: '  Fix cart  ', description: '  Round cents  ' }), {
    title: 'Fix cart',
    description: 'Round cents',
  })
  assert.deepEqual(workItemDraftErrors({ title: '  ', description: 'Body' }), {
    title: true,
    description: false,
  })
  assert.deepEqual(workItemDraftErrors({ title: 'Title', description: ' ' }), {
    title: false,
    description: true,
  })
  assert.throws(
    () => workItemInputFromDraft({ title: '  ', description: 'Body' }),
    error =>
      error instanceof WorkItemValidationError &&
      error.field === 'title' &&
      error.message === 'A work item needs a title',
  )
  assert.throws(
    () => workItemInputFromDraft({ title: 'Title', description: '  ' }),
    error =>
      error instanceof WorkItemValidationError &&
      error.field === 'description' &&
      error.message === 'A work item needs a description',
  )
})

test('a new work item derives its id from its workspace-local number', () => {
  const workItem = createWorkItem(3, 1000, { title: '  Add toggle  ', description: '  Persist it  ' })

  assert.deepEqual(workItem, {
    id: workItemIdForNumber(3),
    number: 3,
    title: 'Add toggle',
    description: 'Persist it',
    createdAt: 1000,
  })
  assert.equal(workItem.id, 'work-item-3')
  assert.throws(() => createWorkItem(0, 1000, { title: 'Title', description: 'Body' }), RangeError)
  assert.throws(() => createWorkItem(1, Number.NaN, { title: 'Title', description: 'Body' }), RangeError)
})

test('work item store trims, numbers, orders newest first, and persists', () => {
  const { repository, state } = makeWorkItemRepository([
    workItemRecord(2, { createdAt: 20 }),
    workItemRecord(9, { title: '   ', createdAt: 30 }),
    workItemRecord(1, { createdAt: 10 }),
  ])

  let now = 100
  const store = createWorkItemStore(repository, { now: () => now })
  let notifications = 0

  store.subscribe(() => {
    notifications += 1
  })

  assert.equal(state.loadCalls, 1)
  assert.deepEqual(
    store.getSnapshot().workItems.map(workItem => workItem.number),
    [2, 1],
    'invalid stored work items are skipped and valid ones are newest first',
  )

  const workItem = store.add({ title: '  Third  ', description: '  Three  ' })

  assert.deepEqual(workItem, {
    id: 'work-item-3',
    number: 3,
    title: 'Third',
    description: 'Three',
    createdAt: 100,
  })
  assert.deepEqual(store.getSnapshot().workItems.map(item => item.number), [3, 2, 1])
  assert.equal(notifications, 1)
  assert.equal(state.saves.length, 1)
  assert.equal(state.saves[0][0].id, 'work-item-3')
  assert.equal(store.getSnapshot(), store.getSnapshot(), 'snapshot stays referentially stable')

  now = 200
  assert.equal(store.add({ title: 'Fourth', description: 'Four' }).number, 4)
  assert.equal(notifications, 2)
})

test('work item store rejects blank drafts without touching storage', () => {
  const { repository, state } = makeWorkItemRepository()
  const store = createWorkItemStore(repository)

  assert.throws(
    () => store.add({ title: '  ', description: 'Body' }),
    error => error instanceof WorkItemValidationError && error.field === 'title',
  )
  assert.throws(
    () => store.add({ title: 'Title', description: '  ' }),
    error => error instanceof WorkItemValidationError && error.field === 'description',
  )
  assert.equal(store.getSnapshot().workItems.length, 0)
  assert.equal(state.saves.length, 0)
})

test('work item store tolerates unreadable and unwritable storage', () => {
  const unreadable = createWorkItemStore({
    load() {
      throw new Error('storage denied')
    },
    save() {},
  })

  assert.deepEqual(unreadable.getSnapshot().workItems, [])

  const unwritable = createWorkItemStore({
    load: () => [],
    save() {
      throw new Error('storage denied')
    },
  })

  const workItem = unwritable.add({ title: 'Still works', description: 'In memory' })

  assert.equal(unwritable.getSnapshot().workItems[0].id, workItem.id)
})

test('a stored work item has only title, description, and system metadata', () => {
  const windowMock = installWindow()

  try {
    const store = createWorkItemStore(createBrowserWorkItemRepository('ws-1'), { now: () => 50 })

    const workItem = store.add({
      title: 'Add dark mode',
      description: '## Overview\n\n## Requirements\n- \n\n## Constraints\n- ',
    })

    assert.deepEqual(workItem, {
      id: 'work-item-1',
      number: 1,
      title: 'Add dark mode',
      description: '## Overview\n\n## Requirements\n- \n\n## Constraints\n-'.trimEnd(),
      createdAt: 50,
    })

    const stored = JSON.parse(windowMock.values.get(workItemStorageKey('ws-1')))

    assert.deepEqual(stored, [workItem])
    assert.deepEqual(Object.keys(stored[0]).sort(), ['createdAt', 'description', 'id', 'number', 'title'])
    assert.equal(Object.hasOwn(stored[0], 'templateId'), false)
  } finally {
    windowMock.restore()
  }
})

test('browser work item repository keeps work items per workspace and survives reload', () => {
  const windowMock = installWindow()

  try {
    const first = createBrowserWorkItemRepository('ws-1')
    const second = createBrowserWorkItemRepository('ws-2')
    const workItem = workItemRecord(1)

    assert.equal(workItemStorageKey('ws-1'), 'dsh-agentic-software-factory.work-items.ws-1')
    assert.equal(legacyIssueStorageKey('ws-1'), 'dsh-agentic-software-factory.issues.ws-1')
    assert.throws(() => createBrowserWorkItemRepository('  '), RangeError)
    assert.deepEqual(first.load(), [])

    first.save([workItem])

    assert.equal(windowMock.values.has(workItemStorageKey('ws-1')), true)
    assert.equal(windowMock.values.has(workItemStorageKey('ws-2')), false)
    assert.deepEqual(first.load(), [workItem])
    assert.deepEqual(second.load(), [])

    windowMock.values.set(workItemStorageKey('ws-1'), '{not json')
    assert.deepEqual(first.load(), [])
    windowMock.values.set(workItemStorageKey('ws-1'), JSON.stringify({ not: 'an array' }))
    assert.deepEqual(first.load(), [])

    windowMock.values.set(workItemStorageKey('ws-1'), JSON.stringify([workItem]))

    const reloaded = createWorkItemStore(createBrowserWorkItemRepository('ws-1'), { now: () => 50 })
    const next = reloaded.add({ title: 'Second', description: 'Two' })

    assert.equal(next.number, 2)
    assert.equal(createWorkItemStore(createBrowserWorkItemRepository('ws-1')).getSnapshot().workItems.length, 2)
    assert.equal(createWorkItemStore(createBrowserWorkItemRepository('ws-2')).getSnapshot().workItems.length, 0)

    first.save([])

    assert.deepEqual(JSON.parse(windowMock.values.get(workItemStorageKey('ws-1'))), [])
  } finally {
    windowMock.restore()
  }
})

test('legacy issues load as work items with canonical ids', () => {
  const windowMock = installWindow()

  try {
    windowMock.values.set(
      legacyIssueStorageKey('ws-1'),
      JSON.stringify([
        { id: 'issue-1', number: 1, title: 'Old first', description: 'One', createdAt: 10 },
        { id: 'issue-2', number: 2, title: 'Old second', description: 'Two', createdAt: 20 },
      ]),
    )

    const repository = createBrowserWorkItemRepository('ws-1')
    const store = createWorkItemStore(repository)
    const { workItems } = store.getSnapshot()

    assert.deepEqual(
      workItems.map(workItem => [workItem.id, workItem.number, workItem.title, workItem.description, workItem.createdAt]),
      [
        ['work-item-2', 2, 'Old second', 'Two', 20],
        ['work-item-1', 1, 'Old first', 'One', 10],
      ],
    )
    assert.equal(windowMock.values.has(workItemStorageKey('ws-1')), false, 'reading does not write a migration')

    const added = store.add({ title: 'New third', description: 'Three' })

    assert.equal(added.id, 'work-item-3')
    assert.equal(added.number, 3)
    assert.equal(windowMock.values.has(workItemStorageKey('ws-1')), true)
    assert.equal(windowMock.values.has(legacyIssueStorageKey('ws-1')), false, 'saving removes the legacy key')
    assert.deepEqual(
      JSON.parse(windowMock.values.get(workItemStorageKey('ws-1'))).map(workItem => workItem.id),
      ['work-item-3', 'work-item-2', 'work-item-1'],
    )
  } finally {
    windowMock.restore()
  }
})

test('a populated new work item key wins, while an empty or corrupt key falls back to legacy issues', () => {
  const windowMock = installWindow()

  try {
    windowMock.values.set(
      legacyIssueStorageKey('ws-1'),
      JSON.stringify([{ id: 'issue-1', number: 1, title: 'Legacy', description: 'Old', createdAt: 10 }]),
    )
    windowMock.values.set(workItemStorageKey('ws-1'), JSON.stringify([workItemRecord(5)]))

    assert.deepEqual(
      createBrowserWorkItemRepository('ws-1').load().map(workItem => workItem.id),
      ['work-item-5'],
    )

    windowMock.values.set(workItemStorageKey('ws-1'), '{not json')

    assert.deepEqual(
      createBrowserWorkItemRepository('ws-1').load().map(workItem => workItem.id),
      ['work-item-1'],
      'a corrupt current key must not hide the legacy items',
    )

    windowMock.values.set(workItemStorageKey('ws-1'), '[]')

    assert.deepEqual(
      createBrowserWorkItemRepository('ws-1').load().map(workItem => workItem.id),
      ['work-item-1'],
      'an empty current key must not hide the legacy items',
    )
    assert.deepEqual(
      createWorkItemStore(createBrowserWorkItemRepository('ws-1')).getSnapshot().workItems,
      [
        {
          id: 'work-item-1',
          number: 1,
          title: 'Legacy',
          description: 'Old',
          createdAt: 10,
        },
      ],
    )
  } finally {
    windowMock.restore()
  }
})

test('malformed work item records are skipped without discarding valid ones', () => {
  const windowMock = installWindow()

  try {
    windowMock.values.set(
      workItemStorageKey('ws-1'),
      JSON.stringify([
        workItemRecord(1),
        { ...workItemRecord(2), title: '   ' },
        { ...workItemRecord(3), number: 0 },
        { ...workItemRecord(4), createdAt: null },
        { id: 7 },
        workItemRecord(5),
      ]),
    )

    const store = createWorkItemStore(createBrowserWorkItemRepository('ws-1'))

    assert.deepEqual(
      store.getSnapshot().workItems.map(workItem => workItem.id),
      ['work-item-5', 'work-item-1'],
    )
  } finally {
    windowMock.restore()
  }
})

test('browser work item repository tolerates storage failures', () => {
  const windowMock = installWindow()

  try {
    const originalSetItem = globalThis.window.localStorage.setItem

    globalThis.window.localStorage.setItem = () => {
      throw new Error('quota exceeded')
    }

    const store = createWorkItemStore(createBrowserWorkItemRepository('ws-1'))

    assert.doesNotThrow(() => store.add({ title: 'Still in memory', description: 'Works' }))
    assert.equal(store.getSnapshot().workItems.length, 1)
    globalThis.window.localStorage.setItem = originalSetItem

    globalThis.window.localStorage.getItem = () => {
      throw new Error('storage denied')
    }

    assert.deepEqual(createBrowserWorkItemRepository('ws-1').load(), [])
  } finally {
    windowMock.restore()
  }
})

test('stored work items with a mismatched id/number are skipped and duplicate ids collapse', () => {
  const valid = workItemRecord(1)
  const mismatch = workItemRecord(1, { id: 'work-item-5', number: 1, createdAt: 5 })
  const duplicate = { ...valid, createdAt: 99 }
  const { repository } = makeWorkItemRepository([mismatch, valid, duplicate])
  const store = createWorkItemStore(repository)

  assert.deepEqual(store.getSnapshot().workItems.map(workItem => workItem.id), ['work-item-1'])
  assert.equal(store.add({ title: 'Next', description: 'Next body' }).number, 2)
})
