# Factory core

The framework-free core of the Software Factory. `src/ui/` renders it and
`src/host/` connects it to DSH. Nothing here may import React, DOM APIs, Node
builtins, or DSH packages: modules use only local relative imports
(type-only where a type is all they need). The purity tests in the test suite
enforce this.

Each domain owns one subfolder and exposes its public surface through that
folder's `index.ts`. Other domains and the UI import only the public surface.

```
src/factory/
  workflow/    pure contract surface: template/role/stage/gate/output types,
               Light/Full v4 templates (task-graph Implement), legacy v3
               Light/Full for recovery, the preserved Plan v2 template, the
               startable catalog, template validation,
               checkStartSupport, the verification model, task-graph plan
               contracts/validation/plan-hash/ready-set scheduler
  verification/ `.factory/config.json` parser/resolver (zod boundary)
  artifacts/   Markdown scanning/counting/content checks, artifact identity,
               the result JSON schema builder, draft validation
  execution/   RunRecord and journal types, pure transitions, prompt builder,
               read projection, EnginePorts, the ExecutionEngine
  project-record/ pure `.factory` record model: project identity, deterministic
               run manifest, export paths, serialization, export eligibility
  app/         FactoryService over the engine and typed app errors
  project/     factory project = the link to one DSH workspace (browser-local)
  work-item/   the Work Item: title + description; its only action is Run
               (browser-local)
  run/         preserved legacy browser-local v1 run domain (model, store,
               repository, old templates); not composed by the live page
```

Dependency direction: `workflow` and `artifacts` are leaves; `execution` may
import their types/values; `project-record` imports only `execution` types and
its read projection; `app` imports `execution`; `project`, `work-item`,
and the legacy `run` consist of browser-local stores behind repository ports.
The UI imports these public surfaces and never duplicates their rules. There is
no `agents/` or `sessions/` domain: stage roles are part of the workflow
contract, the root session id lives on the run record, and DSH agent/session
handling lives in `src/host/agents.ts`.

## workflow/

The pure contract for what can execute:

- `contracts.ts` — v2 (`WorkflowTemplate`, `StageSpecV2`), v3
  (`WorkflowTemplateV3`, `StageSpecV3`, `CaptureSpec`, `ReviewContract`,
  `ReviewDecision`, `RepairPolicy`, `ArtifactProducer`, `StageKind`,
  `VerificationCommand`), and v4 (`StageSpecV4` with `plan`/`graph` contracts,
  `WorkflowTemplateV4`) contracts, plus `RoleProfile`, `GateSpec`, outputs,
  checks, completion, template ids, legacy entry, and start-support types.
  Widened `StageSpec` is the persisted snapshot shape; new v3 fields are
  optional so v2/v3 records keep validating. `StageKind` is only `agent`,
  `checks`, or `report`; task-graph execution is not a stage kind.
- `templates.ts` — the frozen startable **Light v4** (Brief → Plan → Implement
  (task graph) → Test → Deliver) and **Full v4** (Brief → Requirement → Design →
  Plan → Implement (task graph) → Test → Review → Deliver) templates, the legacy
  **Light v3** / **Full v3** templates kept for recovery, and the preserved
  **Plan v2** template. Brief, Requirement, and
  Design are read-only planner stages that produce `brief.md`, `requirements.md`,
  and `design.md`; the implementer receives the template's planning artifacts as
  inputs, and the Full reviewer receives them too. In v4, the Plan stage
  produces `plan.md` plus the structured task graph (`plan: { producesGraph:
  true }`); the Implement stage stays an agent stage but carries the graph
  contract (concurrency 2, 3 attempts, 900 s per attempt, protected CI/gate
  paths) that makes the engine schedule a fresh child per task attempt.
  Human mode stops once per plan revision at the plan gate after Plan and
  before any Implement task or child starts; Auto records an automatic
  approval.
  Implement is a
  workspace-isolated implementer stage with `implementation.md` output and a
  git-diff capture (`implement.diff`, text, 262,144-byte evidence budget; an
  oversized diff is bounded with a notice rather than failing the run); Test is
  an engine checks stage that runs snapshotted verification commands and writes
  `test-report.md`; Review is a read-only reviewer stage with a structured
  `pass`/`needs_revision` decision and `review.md`; Deliver is an engine report
  stage writing `delivery.md`. Test and Review declare repair to implement (two
  rounds). The planner/implementer/reviewer presets are
  `software-factory-planner` / `software-factory-implementer` /
  `software-factory-reviewer`.
- `catalog.ts` — `WORKFLOW_CATALOG` is `[Light v4, Full v4]`; the legacy Plan
  v2 and Light/Full v3 entries plus `WORKFLOW_DISPLAY_CATALOG` keep their names
  for recovery and are not startable. `checkStartSupport` accepts Light or Full
  + `auto` or `human` + `new`; Plan, legacy templates, and unknown templates
  return `unsupported-template`, other refusals `unsupported-approval` /
  `unsupported-session` (precedence template → approval → session).
- `plan.ts` — the pure task-DAG contract: `TaskNode`/`TaskGraph`/
  `PlanRoleProfile`/`PlanRevision`/`PlanDecision`, canonical `provider/model`
  keys, write-scope glob validation/matching/overlap, protected task paths,
  `parseTaskGraph` (structure, duplicate/unknown/self/cycle dependencies, role
  usage, capability/write-scope consistency; it normalizes a missing/null/
  string `writeScope` and drops roles no task uses), `validatePlanForSupport` (host
  presets/capability classes, model catalog, snapshotted check ids),
  `canonicalPlanPayload` (stable JSON over graph, roles, role models, spec
  artifacts), and `readyTaskIds` (deterministic ready-set scheduler bounded by
  concurrency and write-scope overlap).
- `validate.ts` — validates v2, v3, and v4 templates, collecting every issue:
  duplicate ids, unknown/forbidden roles, unsupported kind/pattern/isolation,
  producer/kind mismatch, non-linear `onPass`, inputs not produced earlier,
  output/capture gate rules, invalid captures/review/repair contracts, unknown
  repair targets, v4-only `plan`/`graph` contracts, retry/limit errors, invalid completion, and a non-first
  entry stage.
- `verification.ts` — verification config constants, command-gate derivation,
  and `resolveRunStages` (injects the snapshotted command gates into the
  checks stage for a run).

## artifacts/

Code-defined content rules for Markdown artifacts and the typed result:

- `markdown.ts` — `scanMarkdownSections` / `findMarkdownSection` (ATX level-2
  headings, case-insensitive after trimming, closing hashes stripped, fenced
  code ignored, bodies end at the next level-1/2 heading),
  `countCodePoints`, `countNonWhitespaceChars`, `utf8ByteLength`,
  `checkArtifactContent` (non-empty, byte maximum, whole-artifact and required
  section minimums), and artifact identity: `artifactIdentityPayload`,
  `artifactIdFromIdentityHash`, `artifactId` (`art-` + first 32 hex of
  `sha256(stageId + '\n' + name + '\n' + contentSha256)`).
- `result-schema.ts` — `buildResultSchema` (the JSON schema embedded in the
  stage prompt; DSH 0.4 no longer enforces it as a provider schema, and the
  engine's `validateResultDraft` is authoritative. It still uses only the
  portable DSH 0.3 keyword subset: object root, `type`, `properties`, `required`,
  boolean `additionalProperties`, `items`, scalar `enum`/`const`, exact-one
  `oneOf`, annotations; no length keywords) and `validateResultDraft` with the
  `PRODUCER_STATUSES` (`completed`/`failed`/`needs_input`/`blocked`). Draft
  rules: exact `runId`/`stageId`/`attemptId`, unknown-field rejection,
  summary/reason bounds (4,000 code points each), completed-output completeness
  (every declared output exactly once, no unknown names), per-output byte
  limits from the artifact gate, and a 262,144-byte cap on total serialized
  output content. `failed`/`needs_input`/`blocked` require a reason and may omit
  outputs.

## execution/

- `records.ts` — the immutable `RunRecord` and its parts: plan state
  (`PlanState`, `PlanDecision`, decisions, spec artifacts), task records and
  task attempts (`TaskRecord`, `TaskAttempt` with role/model/base/merge/
  duration/usage), Human approval mode, plan/task journal events, states
  (`queued`/`running`/`awaiting_approval`/`awaiting_decision`/`blocked`/
  `completed`/`failed`/`cancelled`), `StageAttempt` (fencing token, feedback,
  timing, child-session activity anchor, result, gate results, failure, commit
  binding), `ArtifactRef`
  (metadata only, optional commit binding and supersession),
  `WorktreeBinding`, `GateResult`/`GateEvidence`, the journal event union
  (including `attempt.needs_revision`), `MAX_FEEDBACK_CHARS`, and
  `isActiveRunState` / `isTerminalRunState`. v3 records add optional worktree,
  head commit, verification snapshot, and repair-round fields; no new storage
  domain version.
- `transitions.ts` — pure functions only; no IO. Each takes a record and returns
  a new record or a typed `TransitionError` value (never throws): `newRunRecord`,
  `beginExecution`, `promoteAttempt`, `recordAttemptPass`,
  `recordAttemptNeedsRevision`, `recordAttemptFailure`, `recordAttemptActivity`,
  `interruptRunningAttempt`, `blockRun`, `cancelRun`, `nextScheduledAction`,
  and `takeLease`, plus v4 `recordPlanDecision`, `updatePlanRoleModels`,
  `reserveTaskAttempt`, `startTaskAttempt`, `passTaskAttempt`,
  `failTaskAttempt`, `startTaskMerge`, `completeTaskMerge`, `failTaskMerge`,
  and `interruptTaskAttempts`. Rules: pass only with exactly one passing result per required
  gate and exactly the declared outputs/captures; no completion without the
  completion artifact; failing gates fail the attempt; v3 checks failures and
  review `needs_revision` route to the repair target, supersede current
  evidence (so it cannot satisfy a new commit), and stop at the repair-round cap
  with `repair-limit`; evidence must stay bound to `headCommit`; v3
  implement passes record the new commit; transient backoff / attempt cap /
  stage inactivity budget; immediate producer blocks; fencing tokens; stale/duplicate
  attempt ids are no-ops.
- `prompt.ts` — `buildStagePrompt`: role instructions, run/stage/attempt
  identity, work-item prompt, accepted input artifacts with name/hash/bytes and
  content, required outputs and outlines, declared gates, the exact result
  schema, and repair feedback when present. A retry additionally receives a
  pure, prompt-build-time `# Attempt context` (trigger, bounded
  earlier-attempt history, worktree branch/base/current HEAD, and immediate
  feedback), a `# Prior attempt evidence (context only)` section from
  superseded accepted artifacts, and a short `# Retry reminder` near the end.
  Prior evidence cannot satisfy accepted inputs or gates and never includes
  the full `implement.diff` body. The context is never a child transcript.
  Bounds: 16,000 code points for the prompt, 65,536 UTF-8 bytes per input
  artifact, 8,000 code points for feedback, and 64,000 code points aggregate
  for prior evidence; the history shows at most the 12 most recent relevant
  attempts.
- `projection.ts` — pure read model: `RunSummaryView`, `RunDetailView` (plus
  plan, tasks, task attempts, and the host-supplied plan-role support),
  `StageView`, `projectRunSummary`, `projectRunDetail`, `projectStageViews`,
  `projectRunSummaryList` (newest first). Summary carries branch/commits,
  repair rounds, and `reviewRequired`/`reviewOutcome`; stage views carry kind;
  detail adds the verification snapshot; a cancelled run shows non-passed
  stages as `cancelled`; a blocked run shows non-passed stages as `blocked`.
- `ports.ts` — `EnginePorts`: clock, ids, hash, records, artifacts, agent,
  commands, workspaces, and (for v3 starts) worktree and project config.
  The agent port's optional `watchActivity` reports child-session activity;
  ports without it keep wall-clock limits. All are fakeable; the host supplies
  the DSH-backed implementations from
  `src/host/`.
- `engine.ts` — `ExecutionEngine` / `createEngine`, the only writer of run
  records. Per-run serial mutation queue, short global start gate, start
  validation, numbering, drive loop, root create/resume/release, activation
  lifecycle, inactivity-aware deadlines and the activity-watcher lifecycle,
  artifact-before-transition ordering, CAS re-reads,
  cancellation, duplicate/stale classification through `acceptExecutionResult`,
  recovery, and the `whenIdle` / `dispose` / `acceptExecutionResult` testing
  hooks. The engine orchestrates results and gates outside the run queue and
  commits one transition per committed change; it never trusts prose, producer
  claims, or agent-reported gate outcomes (command gates are re-run). A
  rejected or unavailable root blocks the run with `root-unavailable`; the
  engine never creates a replacement root. For v3 runs it snapshots the working
  tree into the run base (initializing git when needed), preflights
  config/capability, creates the worktree at start, executes engine-owned checks
  and report stages, commits the implement worktree and captures the diff,
  routes test/review failures to implement through repair, reattaches the
  worktree on recovery, and removes a completed run's worktree while keeping
  the branch. Before prompting a retry it reads the worktree HEAD through
  `WorktreePort.head` and assembles the attempt context from the record and
  superseded artifacts; missing worktree or artifact data degrades to a
  prompt note instead of failing the attempt.
  The default template set is Light/Full v4. A plan stage pass validates the
  structured task graph, holds a Human run at the plan gate (Auto approves
  automatically), and the Implement stage's graph contract drives the existing
  task scheduler, per-task worktrees, write-scope/check gates, merge, combined
  retest, reset/repair, and restart recovery; the stage then writes
  `implementation.md` and captures `implement.diff` from the integration head.
  Legacy v3 runs recover and execute through their snapshotted stage paths
  without entering the task graph.

## app/

- `factory-service.ts` — `FactoryService` / `createFactoryService`: the pure
  application surface the host routes call. `startRun` validates the workspace
  and support rules, maps the route's session `{ mode }` to the engine's
  `sessionMode`, and returns the projected summary; `listRuns` validates the
  workspace and returns summaries newest first; `getRun` returns the detail or
  `run-not-found` (workspace-scoped); `cancelRun` passes the expected revision
  and workspace; `readArtifact` enforces run/workspace ownership of the
  artifact ref and reads the blob through the engine.
- `errors.ts` — `AppError` with the route-visible code set
  (`invalid-input`, `invalid-json`, `unsupported-template`,
  `unsupported-session`, `unsupported-approval`, `active-run-conflict`,
  `stale-revision`, `workspace-not-found`, `run-not-found`,
  `artifact-not-found`, `forbidden`, `not-found`, `internal`), status mapping
  (400/403/404/409/422/500), the `{ error: { code, message, field? } }`
  envelope, `engineErrorToAppError` (by stable code, never message text), and
  safe internal errors.

## project/ and work-item/

Browser-local state, behind repository ports so a host-owned store can replace
them later:

- `project/` — `FactoryProject` is the factory's 1:1 link to a DSH workspace
  (`workspaceId` only); `ProjectStore` and `ProjectRepository` (the browser
  adapter lives in `src/ui/project/`).
- `work-item/` — `WorkItem` (`id`, workspace-local `number`, `title`,
  `description`, `createdAt`); `createWorkItemStore` validates/trims, assigns
  the next workspace-local number, and persists through `WorkItemRepository`
  (browser adapter in `src/ui/work-item/`). Legacy Issue records are translated
  at that UI boundary; the domain has no `Issue` types. The prompt-template
  selector is a UI-only authoring aid and never a domain field.

## run/ (preserved legacy v1 domain)

`run/` is the earlier browser-local v1 run domain: the `Run` model (configured
attempts over the old `run/templates.ts` Full/Light/Plan snapshot), its store,
repository port, and `activeRunForSession` / session-binding helpers. The live
page **no longer composes it**: host runs replace it, and the Runs view reads
the host. The code and its tests remain because preserved browser-local v1
records are still represented by it and the session-catalogue helper still
imports its pure types/`activeRunForSession`; there is no v1 run start, advance,
or write from the page, and no migration into host runs. Host runs use the
`workflow/` + `execution/` domains above. New work belongs in those domains,
not in `run/`.
