/**
 * Host-side `.factory` exporter.
 *
 * DSH storage stays the authoritative run history; this module writes the
 * derived, human-readable project record next to the selected workspace:
 *
 *   <workspace>/.factory/project.json
 *   <workspace>/.factory/runs/<runId>/manifest.json
 *   <workspace>/.factory/runs/<runId>/artifacts/<name>
 *
 * The writer sits behind a small filesystem port (the Node adapter uses
 * `node:fs/promises`) so a later slice can swap in `ctx.fs` or a remote
 * environment. Exports are serialized per workspace, idempotent, atomic
 * (temp file in the destination directory, then rename; manifests last), and
 * best-effort: every failure becomes a diagnostic and never rejects the run
 * commit or changes run state.
 */
import { randomUUID } from 'node:crypto'
import { link, mkdir, readFile, realpath as fsRealpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isActiveArtifact } from '../factory/execution/records.ts'
import type { RunRecord } from '../factory/execution/records.ts'
import {
  ProjectRecordError,
  buildProjectRecord,
  buildRunManifest,
  factoryProjectIdFromUuid,
  parseProjectRecordJson,
  serializeFactoryJson,
  shouldBackfillRun,
  validateExportPaths,
} from '../factory/project-record/index.ts'
import type { ArtifactsPort } from './artifacts.ts'
import { sha256Hex } from './hash.ts'
import type { WorkspacesPort } from './workspaces.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** Result of an atomic create-if-absent write. */
export type ExclusiveWriteResult = 'created' | 'exists'

/** Minimal filesystem seam for the export; all paths are absolute host paths. */
export interface ProjectFilesPort {
  /** Exact bytes, or null when the file does not exist. */
  read(path: string): Promise<Uint8Array | null>
  /** Atomically replace `path` via a temp file in the same directory. */
  writeAtomic(path: string, bytes: Uint8Array): Promise<void>
  /** Atomically create `path` only when absent; returns which happened. */
  writeExclusive(path: string, bytes: Uint8Array): Promise<ExclusiveWriteResult>
  /** Canonical real path, or null when the path does not exist. */
  realpath(path: string): Promise<string | null>
}

export interface ProjectExportDiagnostic {
  readonly runId: string | null
  readonly message: string
}

export interface ProjectExporterOptions {
  readonly workspaces: WorkspacesPort
  readonly artifacts: ArtifactsPort
  readonly files: ProjectFilesPort
  /** Plugin version read once at activation from the package's `./package.json`. */
  readonly pluginVersion: string
  readonly onDiagnostic?: (diagnostic: ProjectExportDiagnostic) => void
  /** Identity UUID source; tests inject a fixed value. */
  readonly newUuid?: () => string
  /** Clock for `project.json` `createdAt`; tests inject a fixed value. */
  readonly now?: () => Date
}

export interface ProjectExporter {
  /** Schedule (and await) one run export; never rejects. */
  exportRun(record: RunRecord): Promise<void>
  /** Backfill/repair every stopped run and every run with accepted artifacts. */
  reconcile(records: readonly RunRecord[]): Promise<void>
  /** Resolve when no scheduled export is still in flight. */
  whenIdle(): Promise<void>
  /** Stop scheduling new exports; in-flight filesystem work is not awaited. */
  dispose(): void
}

/** Internal abort; the outer queue turns it into a diagnostic. */
class ProjectExportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectExportError'
  }
}

function errorHasCode(error: Error, code: string): boolean {
  return 'code' in error && error.code === code
}

/** Create the Node filesystem adapter used by the live host. */
export function createNodeProjectFiles(): ProjectFilesPort {
  let tempSequence = 0

  const tempPathFor = (target: string): string =>
    join(dirname(target), `.factory-tmp-${process.pid}-${(tempSequence += 1)}-${randomUUID()}`)

  return {
    async read(path: string): Promise<Uint8Array | null> {
      try {
        return await readFile(path)
      } catch (error) {
        if (error instanceof Error && errorHasCode(error, 'ENOENT')) return null

        throw error
      }
    },

    async writeAtomic(path: string, bytes: Uint8Array): Promise<void> {
      const directory = dirname(path)

      await mkdir(directory, { recursive: true })
      const temp = tempPathFor(path)

      try {
        await writeFile(temp, bytes)
        await rename(temp, path)
      } catch (error) {
        await rm(temp, { force: true }).catch(() => undefined)
        throw error
      }
    },

    async writeExclusive(path: string, bytes: Uint8Array): Promise<ExclusiveWriteResult> {
      const directory = dirname(path)

      await mkdir(directory, { recursive: true })
      const temp = tempPathFor(path)

      try {
        await writeFile(temp, bytes)

        try {
          // The link makes the complete document appear at `path` atomically,
          // and fails with EEXIST when another writer already claimed it.
          await link(temp, path)

          return 'created'
        } catch (error) {
          if (!(error instanceof Error)) throw error

          if (errorHasCode(error, 'EEXIST')) return 'exists'

          if (
            errorHasCode(error, 'EPERM') ||
            errorHasCode(error, 'ENOTSUP') ||
            errorHasCode(error, 'EOPNOTSUPP')
          ) {
            // Filesystems without hard links: fall back to O_EXCL create.
            try {
              await writeFile(path, bytes, { flag: 'wx' })

              return 'created'
            } catch (fallbackError) {
              if (fallbackError instanceof Error && errorHasCode(fallbackError, 'EEXIST')) return 'exists'

              throw fallbackError
            }
          }

          throw error
        }
      } finally {
        await rm(temp, { force: true }).catch(() => undefined)
      }
    },

    async realpath(path: string): Promise<string | null> {
      try {
        return await fsRealpath(path)
      } catch (error) {
        if (error instanceof Error && (errorHasCode(error, 'ENOENT') || errorHasCode(error, 'ENOTDIR'))) {
          return null
        }

        throw error
      }
    },
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false

  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false
  }

  return true
}

/**
 * Resolve a validated relative path under `root`, refusing anything that would
 * leave it (defense in depth beside `validateExportPaths`).
 */
function resolveContained(root: string, relativePath: string): string {
  const target = resolve(root, relativePath)
  const rel = relative(root, target)

  if (rel.length === 0 || rel.startsWith('..') || isAbsolute(rel)) {
    throw new ProjectExportError(`Refusing to write outside the workspace: "${relativePath}".`)
  }

  return target
}

/**
 * Real-path containment: walk to the nearest existing ancestor and verify its
 * canonical path stays inside the canonical workspace. A symlinked `.factory`
 * or `.factory/runs/<id>` can therefore never redirect reads or writes outside.
 */
async function assertRealContained(
  files: ProjectFilesPort,
  workspaceRoot: string,
  absolute: string,
): Promise<void> {
  const realRoot = await files.realpath(workspaceRoot)

  if (realRoot === null) {
    throw new ProjectExportError(`Workspace "${workspaceRoot}" cannot be resolved.`)
  }

  let probe = absolute

  for (;;) {
    const real = await files.realpath(probe)

    if (real !== null) {
      const rel = relative(realRoot, real)

      if (rel.length > 0 && (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))) {
        throw new ProjectExportError(
          `Refusing to export through a path outside the workspace: "${absolute}".`,
        )
      }

      return
    }

    const parent = dirname(probe)

    if (parent === probe) return
    probe = parent
  }
}

export function createProjectExporter(options: ProjectExporterOptions): ProjectExporter {
  const files = options.files
  const newUuid = options.newUuid ?? randomUUID
  const now = options.now ?? (() => new Date())
  const onDiagnostic = options.onDiagnostic ?? (() => undefined)
  const tails = new Map<string, Promise<void>>()
  const inFlight = new Set<Promise<void>>()
  const scheduledRevisions = new Map<string, number>()
  let stopped = false

  const report = (runId: string | null, message: string): void => {
    onDiagnostic({ runId, message })
  }

  const parseProjectRecord = (bytes: Uint8Array): string => {
    try {
      return parseProjectRecordJson(decoder.decode(bytes)).factoryProjectId
    } catch (error) {
      if (error instanceof ProjectRecordError) {
        throw new ProjectExportError(
          `The project record ".factory/project.json" is invalid and was left untouched: ${error.message}`,
        )
      }

      throw error
    }
  }

  const ensureProjectIdentity = async (workspaceRoot: string, projectFile: string): Promise<string> => {
    const absolute = resolveContained(workspaceRoot, projectFile)

    await assertRealContained(files, workspaceRoot, absolute)

    const existing = await files.read(absolute)

    if (existing !== null) return parseProjectRecord(existing)

    const created = buildProjectRecord({
      factoryProjectId: factoryProjectIdFromUuid(newUuid()),
      pluginVersion: options.pluginVersion,
      now: now(),
    })

    const result = await files.writeExclusive(absolute, encoder.encode(serializeFactoryJson(created)))

    if (result === 'created') return created.factoryProjectId

    // Another writer (or a concurrent process) claimed the identity first;
    // adopt its document, never overwrite it.
    const raced = await files.read(absolute)

    if (raced === null) {
      throw new ProjectExportError('The project record disappeared while its identity was being claimed.')
    }

    return parseProjectRecord(raced)
  }

  const writeIfChanged = async (
    workspaceRoot: string,
    absolute: string,
    bytes: Uint8Array,
  ): Promise<void> => {
    await assertRealContained(files, workspaceRoot, absolute)

    const existing = await files.read(absolute)

    if (existing !== null && sameBytes(existing, bytes)) return

    await files.writeAtomic(absolute, bytes)
  }

  const exportInternal = async (record: RunRecord): Promise<void> => {
    const workspace = await options.workspaces.resolve(record.workspaceId)

    if (workspace === null || workspace.path.length === 0) {
      throw new ProjectExportError(`Workspace "${record.workspaceId}" is not available; the project export was skipped.`)
    }

    const workspaceRoot = resolve(workspace.path)
    const activeArtifacts = record.artifacts.filter(isActiveArtifact)
    const paths = validateExportPaths(record.id, activeArtifacts.map(artifact => artifact.name))
    const artifactPaths = new Map(paths.artifacts.map(artifact => [artifact.name, artifact]))
    const payloads: { readonly absolute: string; readonly bytes: Uint8Array }[] = []

    // Read and verify every current accepted artifact before writing anything,
    // so a missing or corrupt blob never produces a manifest referencing it.
    for (const ref of activeArtifacts) {
      const artifactPath = artifactPaths.get(ref.name)

      if (artifactPath === undefined) {
        throw new ProjectExportError(`Artifact "${ref.name}" has no validated export path.`)
      }

      let bytes: Uint8Array

      try {
        bytes = await options.artifacts.get(ref)
      } catch (error) {
        throw new ProjectExportError(
          `Artifact "${ref.name}" could not be read for export: ${error instanceof Error ? error.message : String(error)}`,
        )
      }

      if (bytes.byteLength !== ref.bytes) {
        throw new ProjectExportError(
          `Artifact "${ref.name}" has ${bytes.byteLength} bytes; the record declares ${ref.bytes}.`,
        )
      }

      const digest = await sha256Hex(bytes)

      if (digest !== ref.sha256) {
        throw new ProjectExportError(
          `Artifact "${ref.name}" digest "${digest}" does not match the record's "${ref.sha256}".`,
        )
      }

      payloads.push({
        absolute: resolveContained(workspaceRoot, artifactPath.filePath),
        bytes,
      })
    }

    const factoryProjectId = await ensureProjectIdentity(workspaceRoot, paths.projectFile)
    const manifest = buildRunManifest(record, { factoryProjectId, pluginVersion: options.pluginVersion })
    const manifestPath = resolveContained(workspaceRoot, paths.manifestPath)

    // Accepted artifact bodies first; the manifest is written last.
    for (const payload of payloads) {
      await writeIfChanged(workspaceRoot, payload.absolute, payload.bytes)
    }

    await writeIfChanged(workspaceRoot, manifestPath, encoder.encode(serializeFactoryJson(manifest)))
  }

  const exportRun = (record: RunRecord): Promise<void> => {
    if (stopped) return Promise.resolve()

    const scheduled = scheduledRevisions.get(record.id)

    if (scheduled !== undefined && record.revision < scheduled) {
      // A slower reconciliation snapshot must never overwrite a newer export.
      return Promise.resolve()
    }

    scheduledRevisions.set(record.id, record.revision)

    const previous = tails.get(record.workspaceId) ?? Promise.resolve()

    const run = previous.then(() => exportInternal(record)).catch((error) => {
      report(
        record.id,
        `The .factory export for run "${record.id}" failed: ${error instanceof Error ? error.message : String(error)}`,
      )
    })

    const tracked = run.then(() => undefined)

    tails.set(record.workspaceId, tracked)
    inFlight.add(tracked)

    void tracked.then(() => {
      inFlight.delete(tracked)

      if (tails.get(record.workspaceId) === tracked) tails.delete(record.workspaceId)
    })

    return tracked
  }

  return {
    exportRun,

    async reconcile(records: readonly RunRecord[]): Promise<void> {
      if (stopped) return

      const tasks: Promise<void>[] = []

      for (const record of records) {
        if (shouldBackfillRun(record)) tasks.push(exportRun(record))
      }

      await Promise.all(tasks)
    },

    async whenIdle(): Promise<void> {
      while (inFlight.size > 0) {
        await Promise.all(inFlight)
      }
    },

    dispose(): void {
      stopped = true
    },
  }
}
