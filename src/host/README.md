# Host half

`src/host/` is the DSH-facing side of the plugin: it turns the pure factory
core (`src/factory/`) into a running host service. `src/index.ts` is the DSH
plugin entry; `src/host/plugin.ts` owns activation and teardown; the remaining
modules are DSH-backed engine ports, the storage domain, and the owner-only
routes. All DSH imports here are type-only; DSH runtime services come from
`ctx`, with Node builtins and the bundled zod library for the rest, which keeps
the host bundles self-contained.

## DSH services

`src/index.ts` exports `name = 'dsh-agentic-software-factory'` and
`inject = ['webServer', 'workspaceRegistry', 'agents', 'subagents',
'agentPresets', 'attachments', 'storageDomain', 'credentials', 'sessions',
'subprocess', 'agentDefaultModel', 'llm']`. Cordis activates `apply` only while all of them are
live. `sessions` is required because stage activity is observed through the
session event feed (`session/event`). When one is missing the host service does not start, so the page's host
requests fail visibly instead of falling back to browser-local run execution.
`agentDefaultModel` is required because a run root must be created/resumed with
the host's default model route. `llm` is required for the Light/Full v4 plan gate's
supported-model catalog (`listProviders()`/`listModels()`). `permissionPresets` and `sandboxPolicy` are read
as optional host services **through `ctx.get(...)`**: they are not in `inject`
(a direct `ctx.permissionPresets` property read throws in Cordis for a service
outside `inject`), so legacy Plan recovery still works without them, but a
Light/Full start refuses with `capability-unavailable` when they are absent.

| Service | Used for |
| --- | --- |
| `webServer` | Registering the one owner-only prefix route `/software-factory` (`auth: 'required'`) |
| `workspaceRegistry` | `get(workspaceId)` plus `environments.mainDirectory(defaultEnvironmentId)` for the workspace path; `attachSession` for new run roots; `archivedSessionIds` gate before root resume |
| `agents` | `create({ sessionId, meta: { cwd }, agentOptions })`, `resume({ resumeSessionId, agentOptions })`, handle `dispose()` |
| `subagents` | `getProvider('spawn')` capability check; `startActivation` for stage children |
| `sessions` | `session/event` feed for stage child activity (the engine's inactivity-based deadlines) |
| `agentPresets` | Registering the planner, Captain, implementer, and reviewer presets; selecting the Captain preset on run roots |
| `permissionPresets` / `sandboxPolicy` (optional) | Pinning the run root to `workspace-write` and verifying the resolved child sandbox; required for Light/Full capability checks |
| `attachments` | Content-addressed artifact blobs (`saveFile`, `readFileStream`) |
| `storageDomain` | Opening the durable `software_factory` run domain |
| `credentials` | Durable GitHub account credential record (the only place a GitHub token is stored) |
| `subprocess` | Declared-argv command gates (`spawn`) |
| `agentDefaultModel` | `currentSelection()` — the default route passed to root create/resume |
| `llm` | `listProviders()` / `listModels(provider)` — the Light/Full v4 plan role model selector catalog |

## Lifecycle

`applyHostPlugin(ctx, { registerRoutes })` runs:

1. **Presets** (`agentPresets.register`): `software-factory-planner` (Light/Full
   planning stages and legacy Plan recovery, order 100),
   `software-factory-captain` (order 90),
   `software-factory-implementer` (order 80), and
   `software-factory-reviewer` (order 85). Planner and Captain mount the
   installed `dsh-agentic-software-factory/planner-role` package export whose
   preset-scoped `tools.restrict({ allow: [] })` leaves no tools; the Captain
   and any planner child return one JSON object in their final assistant message
   (DSH 0.4 removed the provider's `structured_output` tool). The implementer
   and reviewer mount `dsh-agentic-software-factory/role-boundary` plus DSH tool
   packages: implementer gets `dsh-tool-fs`, `dsh-tool-fs-search` (with the
   required `sampleOverCapGlobResults: false`), and `dsh-tool-bash`; reviewer
   gets `dsh-tool-fs` (with write/edit/applyPatch off) and `dsh-tool-fs-search`.
   `role-boundary` listens to the serial `agent/created` event, checks
   `agentPresets.composedPreset(agent.ctx)`, filters the configured allow-list
   through `ctx.tools.get(name, agent)`, and calls `agent.ctx.tools.restrict`
   before the child's first turn (preset-scope allow-lists cannot name the
   preset's own tools). The allow-list is implementer
   bash/read/write/edit/apply_patch/glob/grep/read_image and reviewer
   read/glob/grep/read_image; delegation and web tools are never mounted. A
   restrict failure propagates and fails agent creation. Registration failure is
   fatal.
2. **Storage domain** (`openSoftwareFactoryDomain`): opens
   `software_factory` v2. Failure is fatal and disables the host service
   visibly.
3. **Project exporter, ports, engine, service**: reads the plugin version once
   from the package's public `./package.json` export (`plugin-version.ts`),
   creates the `.factory` exporter over one shared artifacts adapter, one
   shared workspaces adapter, and the Node filesystem port, wraps the
   run-record adapter so eligible committed updates schedule exports, then
   builds `createEngine(ports, { onDiagnostic })` and
   `createFactoryService(engine, githubService)`. The GitHub account/repository
   layer (`github-api`, `github-auth`, `github-repositories`,
   `github-connection`, `github-clone`, wired by `github-service`) owns its
   credential record and connection table; it is separate from the `gh`-based
   PR delivery adapter. Engine and export diagnostics are logged
   through the `software-factory` logger. A version lookup failure logs a
   warning and disables `.factory` export without failing activation.
4. **Recovery**: `engine.recover()` is kicked off without awaiting it, so
   activation (and the HTTP server) is not held while a persisted root resumes.
   A recovery load failure is logged; later engine calls surface the failure.
5. **Backfill**: `reconcile(records.loadAll())` is kicked off without awaiting
   it and repairs/exports `.factory` for stopped runs and runs with accepted
   artifacts. A load failure is logged.
6. **Routes**: `registerHostRoutes(ctx, service)` registers the prefix route and
   returns its disposer. Registration failure is fatal.

Every acquired resource is released by **one** `ctx.effect` disposer
(`dsh-agentic-software-factory: host service`) in reverse acquisition order:
routes → engine (timers, activations, root handles) → project exporter (stops
services (clone jobs, sign-in flows, engine timers/activations) → project
exporter (stops scheduling new exports; in-flight filesystem work is not
awaited) → storage domain → preset. Cordis may dispose effects concurrently, so one ordered effect
owns teardown instead of several. A teardown step that fails is logged and the
remaining steps still run. The same teardown runs when activation fails part way
through, so no half-mounted service is left behind. `HostServiceHandle.whenIdle`
waits for engine work, the startup backfill, and in-flight exports. The plugin
logs clear diagnostics: activation steps, recovery/backfill start/load,
preset/domain/route failures, engine diagnostics, export diagnostics, and
teardown failures.

## Storage

- **Domain**: `software_factory`, version 2, layout `per-record`, tables `runs`
  and `github_connections` (`compatibleVersions: [1]` keeps existing run
  records readable). Defined in `src/host/domain.ts` as a plain spec matching DSH's
  `defineDomain` helpers. The value schema is a strict zod 4.6.6 mirror of the
  pure `RunRecord` (all run/attempt states and failure/block codes, artifact and
  command gates, attempts, artifacts, journal event variants) with a
  compile-time type-alignment check.
- **Backend route**: the running host's `storageDomain` configuration resolves
  to `backend: json` (the default when `routes` is unset), i.e. the
  `storage-json` plugin rooted at `$DSH_HOME/storages`. Each record is one
  document at `storages/software_factory/runs/<key>.json` shaped
  `{ "version": 2, "record": { ... } }`; no whole-unit
  `storages/software_factory.json` is written. A put rewrites the whole record
  document, so records are kept small and refs-only (artifact bodies live in
  the attachment store; S3).
- **Keys**: `<workspaceId>_<runId>`, validated by the adapter against
  `/^[a-zA-Z0-9_-]+$/` before any table call (`InvalidRunKeyError`,
  `invalid-run-key`). Host run ids are `run-<uuid>` and DSH workspace ids keep
  the key safe.
- **Write-time validation** (`src/host/records.ts`): the DSH domain validates
  stored records only at open (S2 observed `put` accepting an invalid record),
  so `create`/`update` zod-parse the complete record before any table call. An
  invalid attempted write never reaches the table.
  - `create`: absence check (`get`) then one `put`; an existing key raises
    `RunRecordExistsError` (`run-already-exists`) and no second write happens.
  - `update`: parses current and next, requires the same `workspaceId`/`id`
    (`RunRecordIdentityError`, `run-identity-mismatch`), then performs exactly
    one CAS `table.update` on the stored revision inside the transform. A
    mismatch throws `StaleRunRecordError` (`stale-revision`) with no write and
    the stored state unchanged; a missing key propagates the domain's
    `missing-key` (never an upsert); `put` is never called.
  - `loadAll`: parses every present record; an invalid stored record rejects
    loudly rather than being silently skipped.
- **Open-time behavior**: `invalidRecords` is deliberately not configured, so
  the dry default rejects well-formed version-1 documents whose record fails
  zod with `invalid-record` (files preserved, domain open fails, per S2).
- **v3/v4 additive fields**: run records may add optional `worktree`
  (`path`, `branch`, `baseCommit`, `repositoryRoot`), `headCommit`,
  `verification`, and `repairRounds`; artifact refs may add `commitId` and
  `superseded`; stage snapshots accept v3 kinds/producer/captures/review/repair
  and `templateVersion` 3; v4 records add optional `plan`, `tasks`,
  `taskAttempts`, and `templateVersion` 4 with the same stage shape plus the
  v4 `plan`/`graph` contracts. The runs schema is unchanged from version 1, so
  old run documents keep loading.
- **Accepted M1 limitation (`storage-json` `per-record`)**: malformed JSON and
  documents stamped with an unaccepted version are read by the backend as
  **absent** records. The domain opens successfully, the run is missing from
  host state, the files remain on disk untouched, and there is no error or
  integrity layer to detect it. This was observed in S2 and in the T2.8 real
  host (a malformed document and a `version: 2` document read as absent after
  restart; the host booted, the valid runs loaded, and the bogus ids returned
  404). The write-time validation above keeps every record this plugin writes
  schema-valid; it cannot detect these backend-absent documents. Run documents
  stay refs-only to keep them small.

## Workspace project record (`.factory`)

DSH storage (the run domain, attachments, and sessions) is authoritative. The
exporter adds a derived, reviewable record beside the selected local workspace:

```text
<workspace>/.factory/project.json
<workspace>/.factory/config.json              # user-owned, never written here
<workspace>/.factory/plan/                    # user-owned, never written here
<workspace>/.factory/runs/<runId>/manifest.json
<workspace>/.factory/runs/<runId>/artifacts/<name>   # Markdown + implement.diff
```

- **Pure model** (`src/factory/project-record/`): zod `projectRecordSchema` /
  `runManifestSchema`, `buildProjectRecord`, `buildRunManifest` (stable key
  order; ISO-8601 UTC timestamps; gate outcomes only; only current
  `record.artifacts`, i.e. superseded repair evidence is skipped; v3 runs add
  branch/base/head commit, repair-round, review-outcome, and verification
  metadata; artifact `format` may be `text` for the diff and may carry
  `commitId`; v2 manifests keep their original byte shape; no
  prompt/transcript/evidence/attachment-id/worktree-path/host-path fields),
  `validateExportPaths` (rejects separators, traversal, absolute paths, hidden
  segments, duplicate names, and unsafe ids), deterministic
  `serializeFactoryJson`, and the eligibility predicates.
- **Exporter** (`project-export.ts`): `createProjectExporter({ workspaces,
  artifacts, files, pluginVersion, onDiagnostic, newUuid?, now? })` exposes
  `exportRun(record)`, `reconcile(records)`, `whenIdle()`, and `dispose()`. It
  resolves the workspace directory live (`workspaces.resolve(record.workspaceId)`,
  never `record.workspacePath`), reads and verifies every current accepted
  artifact body (SHA-256 and byte length, including `implement.diff`) before any
  write, claims/adopts
  `.factory/project.json` with an atomic exclusive create, writes artifact
  bodies atomically and only when bytes differ, and writes `manifest.json` last.
  Exports are serialized per workspace; a live run without new accepted
  artifacts is not re-exported. Every failure is reported as a diagnostic and
  swallowed.
- **Trigger** (`records.ts`): `createExportingRecordsAdapter(base, exports)`
  delegates `loadAll`/`create`; `update` delegates first and schedules
  `exportRun(next)` only after a successful write, when accepted artifacts grew
  or the run reached `blocked`/`completed`/`failed`/`cancelled`. Export failures
  never reject the record commit. The engine remains the only record writer.
- **Startup backfill**: `reconcile` exports every stopped run and every live run
  with accepted artifacts, restoring missing/corrupt files from DSH without
  rerunning the run.
- **Identity**: `project.json` is the only non-rebuildable piece
  (`factoryProjectId = prj_<uuid>`); a malformed, foreign, or unknown-schema
  document is left untouched and the export aborts with a diagnostic. Deleting
  it starts a new project id; copying a repository duplicates it.
- **Version** (`plugin-version.ts`): reads `version` once from
  `createRequire(import.meta.url).resolve('dsh-agentic-software-factory/package.json')`,
  parsed with zod, so the built bundle and installed profile never hardcode it.
- **Filesystem port** (`ProjectFilesPort`): `read`, `writeAtomic` (temp file in
  the destination directory then rename), and `writeExclusive` (link/O_EXCL).
  `createNodeProjectFiles()` is the live Node adapter. Writes use host `fs`
  directly: they do not follow DSH tool/sandbox policy and do not reach
  remote/SSH workspace environments. The port leaves room for `ctx.fs` later.
- **Commit/ignore**: the plugin never edits `.gitignore`. Runs no longer require
  a clean tree: the host snapshots the current working tree into the run base
  (initializing git when needed) and captures uncommitted changes without moving
  the user's branch. Commit or ignore `.factory/runs/` and `.agents/` between
  runs to keep snapshots focused. `.factory/config.json` and `.factory/plan/`
  are user-owned and never written by the exporter; a missing config means the
  run has no verification commands. Work Items and the browser project link are
  not exported; UI export status, retention/GC, and fork detection are out of
  scope.
- **Routes**: the artifact read route serves Markdown as
  `text/markdown; charset=utf-8` and captured diff artifacts as
  `text/plain; charset=utf-8`.

## Routes

`registerHostRoutes(ctx, service)` registers one `webServer` prefix route
`{ kind: 'prefix', path: '/software-factory', auth: 'required', handler }` and
returns the disposer. `auth: 'required'` means DSH admission refuses a request
without a valid owner cookie with 401 before the handler runs (S4 observed this
live).

The handler casts the admitted peer and calls the pure seam:

```ts
handleRequest(service, { principalKind, method, path, body })
  -> { status, headers, json, text }
```

`handleRequest` checks `principalKind === 'owner'` first (403 `forbidden` for a
missing or non-owner principal, before any path/body/service work), decodes the
documented path shapes (ids are URL-decoded; only the repository page query is
read), validates
the JSON body, calls only the `FactoryService`, and maps typed `AppError`s by
code. The route layer imports no storage/records/domain code and never reads or
writes run storage — `tests/host-routes.test.mjs` asserts that statically. The
Node adapter checks the peer, reads at most 32 KiB of UTF-8 body, and writes
status, headers, and body.

| Method | Path | Success | Request / notes |
| --- | --- | --- | --- |
| GET | `/software-factory/workspaces/:workspaceId/runs` | 200 `{ runs: RunSummaryView[] }` | newest first; validates the workspace |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId` | 200 `{ run: RunDetailView }` | workspace-scoped; unknown → 404 `run-not-found` |
| POST | `/software-factory/workspaces/:workspaceId/runs` | 201 `{ run: RunSummaryView }` | body `{ workItemId, prompt, templateId, approvalMode, session: { mode } }` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/cancel` | 200 `{ run: RunSummaryView }` | body `{ expectedRevision }` (integer); stale → 409 `stale-revision`; allowed while `awaiting_approval` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/plan-decision` | 200 `{ run: RunSummaryView }` | body `{ expectedRevision, requestId, planRevision, planHash, outcome, message? }`; `request_changes`/`reject` require a message; stale plan → 409 `stale-plan` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/plan-models` | 200 `{ run: RunSummaryView }` | body `{ expectedRevision, requestId, planRevision, planHash, roleModels }`; only while `awaiting_approval`; recomputes the pending plan hash |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId/artifacts/:artifactId` | 200 Markdown text | `text/markdown; charset=utf-8`; artifact must be referenced by that run in that workspace |
| GET | `/software-factory/github/auth` | 200 `{ auth }` | signed-in account metadata only; never a token |
| POST | `/software-factory/github/auth/device` | 200 `{ flow }` | start an OAuth device flow (needs a configured client id) |
| GET | `/software-factory/github/auth/device/:flowId` | 200 `{ flow }` | host-side flow state |
| POST | `/software-factory/github/auth/device/:flowId/cancel` | 200 `{ flow }` | stop polling |
| POST | `/software-factory/github/auth/pat` | 200 `{ auth }` | body `{ token }`; validated once and never echoed |
| POST | `/software-factory/github/auth/disconnect` | 200 `{ auth }` | delete the credential record |
| GET | `/software-factory/github/repos?page=N` | 200 `{ repositories, page, hasMore }` | one page of accessible repositories |
| POST | `/software-factory/github/repos` | 201 `{ repository }` | body `{ name, description?, private? }`; personal repo, `auto_init: false` |
| GET | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | link plus live git state |
| PUT | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | body `{ owner, repo, replaceRemote?, initGit? }` |
| DELETE | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | unlink; git state untouched |
| POST | `/software-factory/github/clones` | 202 `{ job }` | body `{ owner, repo, parentDirectory, directoryName? }` |
| GET | `/software-factory/github/clones/:jobId` | 200 `{ job }` | clone job status |

Body rules: the body must be a JSON object with exactly the documented fields
(zod strict objects). Malformed or empty JSON → 400 `invalid-json`; non-object
JSON, missing/wrong-type fields, unknown fields, and a non-integer
`expectedRevision` → 400 `invalid-input` with a `field` path; over 32 KiB of
UTF-8 bytes → 400 `invalid-input`. Every response, including errors, carries
`Cache-Control: no-store`.

Errors use `{ "error": { "code", "message", "field"? } }` with these codes and
statuses (from `src/factory/app/errors.ts`):

| Code | Status |
| --- | --- |
| `invalid-input`, `invalid-json` | 400 |
| `forbidden` | 403 |
| `workspace-not-found`, `run-not-found`, `artifact-not-found`, `not-found` | 404 |
| `active-run-conflict`, `stale-revision`, `stale-plan` | 409 |
| `unsupported-template`, `unsupported-session`, `unsupported-approval` | 422 |
| `github-auth-required` | 401 |
| `github-insufficient-permission`, `github-flow-denied` | 403 |
| `github-repo-not-found`, `github-flow-not-found` | 404 |
| `github-remote-conflict`, `github-clone-destination-exists` | 409 |
| `github-flow-expired` | 410 |
| `github-not-git-repo`, `github-clone-failed`, `github-device-flow-unavailable` | 422 |
| `github-rate-limited` | 429 |
| `github-credential-store-unavailable` | 503 |
| `internal` | 500 |

Unknown methods and paths return the 404 `not-found` envelope without touching
the service. Unexpected service failures become a safe 500 `internal` (no
message/path leakage). Unsupported starts are 422 with typed codes; a stale
cancel is 409; artifact reads enforce run/workspace ownership before touching
the blob (missing → 404 `artifact-not-found`; corrupt/read fault → safe 500
`internal`). The routes are covered by `tests/host-routes.test.mjs` and the
composition test `tests/host-composition.test.mjs`.

## GitHub account and repository connection

The `gh` CLI adapter (`github.ts`) still owns pull-request delivery. The
account/repository layer is separate:

- `github-api.ts` — bounded, timed `fetch` client for `api.github.com` and the
  OAuth device endpoints, with typed status/rate-limit errors and redacted
  diagnostics.
- `github-auth.ts` — in-memory device-flow state machine, PAT validation, and
  the `dsh-agentic-software-factory/github` `grant` credential record. Views
  never include tokens or device codes; a 401 invalidates the record.
- `github-repositories.ts` — repository list/pagination, lookup, and personal
  creation.
- `github-connection.ts` — git root/remote inspection, origin add/replace,
  link storage, and unlink. Connect never pushes, pulls, or fetches.
- `github-clone.ts` — destination-owned clone jobs, ephemeral `GIT_ASKPASS`
  helper, workspace registration, and automatic link. A failed clone removes
  only a destination this operation created.

The OAuth App client id is public configuration: set plugin config
`githubClientId` or `DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID`. Without it the
device-flow button is hidden and PAT sign-in remains. The default clone parent
is `~/GitHub`, injectable and editable in the UI.

## Engine adapters

The engine port contracts live in `src/factory/execution/ports.ts`; these
modules implement them over DSH.

### Agent (`agents.ts`)

- `createRoot({ sessionId, workspaceId, cwd })`: `ctx.agents.create({ sessionId,
  meta: { cwd }, agentOptions: ctx.agentDefaultModel.currentSelection() })`,
  selects the Captain preset on the new session, pins the root's permission
  preset to `workspace-write` through `ctx.get('permissionPresets')` (when
  present) and verifies the resolved `sandboxPolicy` mode, then
  then `workspaceRegistry.get(workspaceId).attachSession(sessionId)` so DSH 0.4
  explicitly accounts the run root to its workspace; holds the handle. A
  rejected create, Captain selection, or attach throws (the engine blocks
  `root-unavailable` and never creates a replacement). The root is the run's
  Captain session, so the host default route is always supplied.
- `resumeRoot(sessionId)`: checks `ctx.workspaceRegistry.archivedSessionIds`
  first (raw `ctx.agents.resume` still succeeds for an archived session) and
  returns `'unavailable'` for an archived session; otherwise
  `ctx.agents.resume({ resumeSessionId, agentOptions:
  ctx.agentDefaultModel.currentSelection() })`. Failures return `'unavailable'`;
  it never creates a replacement. An already-held root is treated as resumed
  without a second DSH resume. The resumed Agent gets the Captain preset
  re-mounted (a fresh resume opens a fresh scope) and `workspace-write` is
  re-pinned/verified again; a session recorded under a different preset is
  refused as unavailable rather than overwritten.
- `releaseRoot(sessionId)`: waits up to 30 seconds for the Captain session's
  queued turn to settle, then disposes and drops the held handle; repeated
  release is tolerated. The engine keeps a terminal/blocked run's Captain handle
  live until plugin dispose so the session stays inspectable, then releases it
  through this path. The session stays durable and resumable.
- `wakeCaptain({ rootSessionId, message })`: queues one user-role coordination
  message on the held Captain agent with `followup`; the engine never waits on
  or reads the reply. A missing root throws (the engine treats Captain
  availability as non-gating and reports the diagnostic).
- `checkCapabilities()`: requires the `spawn` provider and its `agentPreset`
  and `depthLimit` capabilities (`agentOptions` is not required because stage
  children use no model override). Legacy Plan children need nothing more.
- `checkWriteCapabilities()`: additionally requires the optional
  `permissionPresets`/`sandboxPolicy` services; the v3 preflight, queued v3
  drive, and v3 agent stages use it, so legacy Plan recovery is not affected.
- `startStage(input)`: gates on capabilities and a held root handle, then
  `ctx.subagents.startActivation({ provider: 'spawn', label:
  'factory-<stageId>', delivery: 'caller', parent: root.agent, prompt: [{ type:
  'text', text }], agentPreset: the stage role's preset (planner, implementer,
  or reviewer), maxDepth: 1, cwd,
  signal })`. DSH 0.4 has no `outputSchema` start option. For a `completed`
  result, the adapter reads the child's final assistant output blocks, joins
  their text, and accepts one complete JSON object (with an optional single
  surrounding code fence); prose, partial JSON, or non-object JSON yields no
  structured result and becomes an engine `invalid-result`. It maps
  `stopReason`, the parsed `structured` value, and `diagnostic`; it never reads
  a transcript as control state, and always exposes a `dispose()` that still
  runs after the result settles.
- `watchActivity(childSessionId, listener)`: subscribes to `session/event` and
  forwards only events whose `session.id` is the watched stage child; events
  from the Captain/root or any other session are ignored. It returns the
  `ctx.on` disposer, which the engine calls when the attempt settles or the
  engine disposes. Ports without this method keep wall-clock deadlines.

### Artifacts (`artifacts.ts`)

`put` UTF-8 encodes the content, computes SHA-256, calls
`ctx.attachments.saveFile({ data, name })`, verifies the returned
`attachmentId === 'sha256:' + hex` and the byte count, and returns
`{ sha256, bytes, attachmentId }`; it never calls `fileHostPath` and never
stores host paths. `get` builds a metadata-only `FileAttachmentRef` and
consumes the **complete** `readFileStream` (so the store's end-of-stream
integrity check runs), bounds the read to 262,144 bytes and the ref's declared
bytes, and maps failures to typed `ArtifactAdapterError` codes
(`artifact-not-found`, `artifact-corrupt`, `artifact-read-failed`,
`artifact-too-large`, `artifact-write-failed`, `artifact-hash-mismatch`).
Retention/GC is outside this scope; stored objects are never deleted automatically.

### Commands (`commands.ts`)

`run({ argv, cwd, timeoutMs, maxOutputBytes, signal })` calls
`ctx.subprocess.spawn` directly with the declared argv, cwd, `stdio: { stdin:
'ignore', stdout: { maxBytes }, stderr: { maxBytes } }`, `graceMs:
COMMAND_GRACE_MS` (1,000 ms), and a signal combining caller abort with the gate
timeout. No shell and no env override. It collects bounded stdout/stderr tails
with lossy/truncation flags, classifies `timedOut`, the terminating signal, and
spawn failures (synchronous throw, rejected outcome, pre-aborted signal, invalid
argv/limits), and returns `{ exitCode, signal, timedOut, stdout, stderr,
truncated, spawnError? }`. The engine turns a non-zero exit or failure into a
failed gate with bounded evidence.

### Worktree (`worktree.ts`)

`createWorktreeAdapter()` implements the engine's `WorktreePort` directly over
git (`node:child_process` argv, no shell):

- `inspect(workspacePath)` → `{ isRepository, clean, headCommit, repositoryRoot }`:
  resolves the repository root, then checks the **whole repository** status
  (`status --porcelain=v1 --untracked-files=normal`) and `rev-parse --verify
  HEAD`. A linked workspace may be a repository subdirectory.
- `head(binding)` → the linked run worktree's current commit from
  `rev-parse --verify HEAD` in `binding.path`, or `null` when it cannot be
  read. This is deliberately separate from `inspect`, which reports the main
  repository's HEAD and would miss work committed only on the run branch.
- `create({ workspacePath, runId, baseCommit })` ensures the pool
  `.agents/worktrees/.gitignore` (`*`, write-once), runs
  `git worktree add -b factory/<runId> <repo>/.agents/worktrees/<runId>
  <baseCommit>`, and returns `{ path, workspaceRoot, branch, baseCommit,
  repositoryRoot, targetBranch }`, where `workspaceRoot` is the directory inside
  the worktree matching the linked workspace (`path` itself for the repository
  root) and `targetBranch` is the branch the workspace had checked out (null for
  a detached HEAD).
- `ensure(binding)`: reattaches an existing branch when the worktree directory
  was removed (prune, verify the branch, `worktree add <path> <branch>`). A stale
  plain directory or wrong-branch checkout inside the pool is removed before
  reattaching; a path outside the pool is refused; a missing branch throws.
- `commit({ binding, message })`: refuses unless the checkout is the run worktree
  on the recorded run branch (the implementer cannot silently commit elsewhere),
  then `git add -A`, returns `{ commitId: null }` when nothing changed, otherwise
  commits onto the run branch (falling back to a factory identity when the
  repository has none) and returns the new HEAD.
- `diff({ binding, fromCommit, toCommit })`: unified `git diff` (bounded
  buffer). `remove(binding, workspacePath, { force?, deleteBranch? })`:
  `git worktree remove` (non-force by default; `force` only for completed-run
  cleanup so untracked verification output cannot keep the worktree alive) plus
  prune. The branch is retained unless `deleteBranch` is set, which happens only
  when discarding a start that created no run; a dirty worktree refuses non-force
  removal.
- `publish({ binding, workspacePath, commitId })`: called only after a run
  completes. Fast-forwards the still-checked-out `targetBranch` to the run's
  implementation commit when the branch is still at the run base and the main
  tree has no tracked-file edits (or, for an unborn branch, when existing files
  match the snapshot and no new run file would overwrite an untracked one).
  Returns `published`, `up-to-date`, or `skipped` with a reason; it never
  creates a merge commit or force-pushes. A skipped publish leaves the run
  branch for manual merging.

The pool's self-ignoring `.gitignore` keeps the main working tree clean during
implementation; the only write to the main checkout is the safe publish above.

### Project config (`project-config.ts`)

`createProjectConfigAdapter()` reads `<path>/.factory/config.json` and returns
`{ kind: 'ok', commands }` (parsed by `src/factory/verification/index.ts`),
`{ kind: 'missing' }`, or `{ kind: 'invalid', message }`. It never writes the
file. The engine creates the worktree first and reads the config from
`worktree.workspaceRoot`, so an ignored/uncommitted config is absent from the
base-commit snapshot and refused; it then snapshots the resolved commands into
the run. `prepareV3Start` discards the start-only worktree/branch when the
config is missing/invalid or the record cannot be created.

### Workspaces, clock, ids, hash

- `workspaces.ts`: `ctx.workspaceRegistry.get(id)` → `{ path }` or null.
- `clock.ts`: system time and system timers.
- `ids.ts`: UUID-based `run-<uuid>`, `attempt-<uuid>`, plain UUID root session
  ids, and a stable `owner-<uuid>` per adapter.
- `hash.ts`: Node `crypto` SHA-256, lowercase hex, for bytes and strings.

## Recovery

`engine.recover()` (kicked off by activation) loads all run records and handles
each persisted `queued`/`running` run not already owned by this engine:

1. A persisted root id is resumed with `resumeRoot(sameId)` (default route).
   Archived, missing, or unresumable roots block the run with
   `root-unavailable`: `run.blocked` is appended, the interrupted attempt
   outcome is recorded, no `run.recovered` is appended, and **no replacement
   root is created**. The adapter gates on `archivedSessionIds` before resume.
2. Otherwise the run takes a new lease `{ owner, epoch: previous + 1 }` and the
   recovery transition is applied: a persisted `running` attempt becomes
   `failed` (`interrupted`) and follows the retry policy (backoff; the attempt
   cap can still block with `attempt-limit`); a persisted `queued` attempt is
   scheduled normally; `run.recovered` is appended with the interrupted attempt
   id (null for a queued run lease takeover).
3. The run's drive restarts. Passed stages are never rerun; only the
   interrupted/queued stage continues.
4. Persisted `blocked`, `completed`, `cancelled`, and `failed` runs are not
   resumed. An old activation is never live; its result is stale and writes
   nothing.
5. Recovery does not hold activation: the load is async. A load failure is
   logged and the service's later calls surface `storage-failed`.
6. Plugin dispose aborts activations, clears timers, and releases roots without
   writing terminal state, so the next activation recovers the same
   interruption.

With the default storage backend, the accepted `per-record` limitation above
also affects recovery: malformed or unaccepted-version documents are simply
absent from the loaded set.

## Tests and verification

Host suites: `tests/host-worktree.test.mjs` (real-git inspect/create/commit/
diff/reattach/remove, branch retention, clean main tree, unsafe ids),
`tests/host-role-boundary.test.mjs` (agent-scope allow-list, other-preset
isolation, restrict failure propagation, preset tool lists),
`tests/factory-verification.test.mjs` (`.factory/config.json` parser and host
adapter), `tests/host-domain.test.mjs` (domain spec, schema round-trip and
rejection, key rule, write validation, CAS, create-only, accepted malformed /
foreign-version limit), `tests/host-agents.test.mjs` (root create/resume with
the default route, archived/unresumable roots and no replacement, capability
gates, activation spec, always-dispose, planner-role restriction),
`tests/host-adapters.test.mjs` (artifact hash/byte/whole-stream checks, command
bounded output and no shell, abort/timeout/spawn classification, workspace,
clock, ids, hash), `tests/host-plugin.test.mjs` (injection, preset registration
by package specifier, domain/service/routes wiring, plugin version lookup,
recovery and `.factory` backfill kickoff, startup export, ordered idempotent
teardown, fatal rollbacks), `tests/host-project-export.test.mjs` (identity
claim/adoption, exact artifact/manifest bytes, no-op and revision re-export,
stale repair, malformed `project.json`, concurrent claims, diagnostics, path
containment, eligibility, `whenIdle`/`dispose`),
`tests/factory-project-record.test.mjs` (manifest content and omissions, path
rejection, deterministic serialization, schema validation, eligibility),
`tests/host-routes.test.mjs` (dispatch,
owner-only, body rules, every error code/status, no-store, no storage access),
`tests/host-composition.test.mjs` (real route + app service + engine over fake
ports, full Plan-compatible run, Light/Full v3 runs with fake worktree/config
ports, restart/recovery, artifact reads, `.factory` export), and
`tests/package.test.mjs` (exports, files, self-contained bundles).

Verification records: `system_planning/spikes/S1a-run-root.md`,
`S1b-role-boundary.md`, `S2-storage.md`, `S3-artifacts.md`, `S4-routes.md`,
`system_planning/spikes/M1-host-verification.md` (T2.8/T4.3 real-host smoke),
`system_planning/spikes/DSH-0.4-migration.md` (0.4 API migration and smoke), and
`system_planning/spikes/LF-phase0-feasibility.md` (Light/Full role boundary,
direct-git worktree, verification, and reviewer probes).
The Web path is verified; **Desktop is unverified** (no Desktop host in this
environment). The accepted storage-json limitation was observed in the smokes.
New run roots are attached to their workspace, but the 0.4 smoke (before the
Captain prompt was added) rendered the programmatic roots as `Session
unavailable` in the Runs view because the live session list did not surface the
unprompted root; live-title/Open-session remains VM-covered. The prompted
Captain path is covered by engine and host-adapter tests, not yet by a recorded
real-host smoke.
