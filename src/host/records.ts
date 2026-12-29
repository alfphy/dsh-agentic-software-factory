/**
 * Run-record storage adapter for the engine's `records` port.
 *
 * The DSH domain validates stored records only at open (S2), so every write is
 * parsed with `runRecordSchema` here before any table call. Reads go through
 * the domain table's in-memory state; `create` is create-only via an absence
 * check before `put`, and `update` is one CAS `table.update` on the stored
 * revision. `loadAll` parses every present record rather than skipping one, so
 * an invalid value is loud, never silently dropped.
 */
import type { RunRecord } from '../factory/execution/records.ts'
import { shouldExportRunUpdate } from '../factory/project-record/index.ts'
import { runRecordSchema, runsKey } from './domain.ts'
import type { RunsTable } from './domain.ts'

export interface RecordsPort {
  loadAll(): Promise<readonly RunRecord[]>
  create(record: RunRecord): Promise<void>
  update(current: RunRecord, next: RunRecord): Promise<void>
}

export class RunRecordExistsError extends Error {
  readonly code = 'run-already-exists'
  readonly key: string

  constructor(key: string) {
    super(`A run record already exists for key "${key}".`)
    this.name = 'RunRecordExistsError'
    this.key = key
  }
}

export class StaleRunRecordError extends Error {
  readonly code = 'stale-revision'
  readonly key: string
  readonly expectedRevision: number
  readonly storedRevision: number

  constructor(key: string, expectedRevision: number, storedRevision: number) {
    super(`Run record "${key}" is at revision ${storedRevision}; expected ${expectedRevision}.`)
    this.name = 'StaleRunRecordError'
    this.key = key
    this.expectedRevision = expectedRevision
    this.storedRevision = storedRevision
  }
}

export class RunRecordIdentityError extends Error {
  readonly code = 'run-identity-mismatch'

  constructor() {
    super('An updated run record must keep the same workspaceId and id as the current record.')
    this.name = 'RunRecordIdentityError'
  }
}

export function createRecordsAdapter(table: RunsTable): RecordsPort {
  // `create` is get-then-put; serializing it stops two concurrent creations for
  // the same key from both succeeding and silently overwriting each other.
  let createQueue: Promise<void> = Promise.resolve()

  return {
    async loadAll(): Promise<readonly RunRecord[]> {
      const records: RunRecord[] = []

      for (const [, value] of table.entries()) {
        records.push(runRecordSchema.parse(value))
      }

      return records
    },

    async create(record: RunRecord): Promise<void> {
      const parsed = runRecordSchema.parse(record)
      const key = runsKey(parsed.workspaceId, parsed.id)

      const attempt = createQueue.then(async () => {
        if (table.get(key) !== undefined) {
          throw new RunRecordExistsError(key)
        }

        await table.put(key, parsed)
      })

      createQueue = attempt.catch(() => undefined)
      await attempt
    },

    async update(current: RunRecord, next: RunRecord): Promise<void> {
      const parsedCurrent = runRecordSchema.parse(current)
      const parsedNext = runRecordSchema.parse(next)

      if (parsedNext.workspaceId !== parsedCurrent.workspaceId || parsedNext.id !== parsedCurrent.id) {
        throw new RunRecordIdentityError()
      }

      const key = runsKey(parsedCurrent.workspaceId, parsedCurrent.id)

      await table.update(key, (stored) => {
        if (stored.revision !== parsedCurrent.revision) {
          throw new StaleRunRecordError(key, parsedCurrent.revision, stored.revision)
        }

        return parsedNext
      })
    },
  }
}

/** The only exporter capability the records wrapper needs. */
export interface RunExportScheduler {
  exportRun(record: RunRecord): Promise<void>
}

/**
 * Wrap a records port so every committed update can schedule a best-effort
 * `.factory` export. `loadAll`/`create` delegate unchanged; `update` delegates
 * first and only schedules after the CAS write succeeded, when the accepted
 * artifact set grew or the run reached a stopped state. Export failures are
 * swallowed here (the exporter logs its own diagnostics), so an export problem
 * can never reject the run commit or change run state.
 */
export function createExportingRecordsAdapter(base: RecordsPort, exports: RunExportScheduler): RecordsPort {
  return {
    loadAll: () => base.loadAll(),
    create: record => base.create(record),

    async update(current: RunRecord, next: RunRecord): Promise<void> {
      await base.update(current, next)

      if (!shouldExportRunUpdate(current, next)) return

      try {
        void Promise.resolve(exports.exportRun(next)).catch(() => undefined)
      } catch {
        // Scheduling is best-effort; a synchronous exporter failure must not
        // turn a committed run-record update into an error.
      }
    },
  }
}
