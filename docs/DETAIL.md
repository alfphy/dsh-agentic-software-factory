# Software Factory — detail

`dsh-agentic-software-factory` adds a native **Software Factory** tab to the
DeepSeek Harness Web sidebar and a host half that owns and executes runs.

The factory connects to one DSH workspace through a project selector and
remembers that link. **Work Items** stay browser-local; **Runs are host-owned**
and execute the built-in **Light** (Brief → Plan → Implement (task graph) → Test
→ Deliver) or **Full** (Brief → Requirement → Design → Plan → Implement (task
graph) → Test → Review → Deliver)
workflow through a deterministic engine in an isolated git worktree. Each
template owns its planning stages; there is no standalone startable Plan
template. The
browser polls and cancels runs, displays their records and artifacts, and never
schedules, executes, or stores run state. User-authored planning files committed
in the workspace (or referenced from the Work Item prompt) are read from the
worktree, but the run's planning stages already produce the brief, requirements,
design, and plan artifacts; the Plan stage returns `plan.md` plus a validated
task graph of Implement task roles. Light is the default start and Auto is the
default approval mode; Human mode waits once per plan revision at a single plan
approval gate before any Implement task or child starts. Plan and
existing-session runs are refused with typed reasons. Completed runs show
template-specific review language (Full shows its review outcome; Light states
that it has no independent review by design). The legacy Plan v2 and Light/Full
v3 templates remain recoverable and are not startable.

This document describes the implemented pipeline behavior after the Light/Full
templates refactor. The implementation plan is
[`system_planning/light-full-templates-refactor-plan.md`](../system_planning/light-full-templates-refactor-plan.md);
the Phase 0 feasibility evidence is
[`system_planning/spikes/LF-phase0-feasibility.md`](../system_planning/spikes/LF-phase0-feasibility.md).
Earlier M1 design documents remain under `system_planning/` for history.

## How it is wired

- **Sources**: `src/index.ts` (host entry), `src/host/planner-role.ts` (preset
  role plugin), and `src/client.ts` (client entry) are built with `tsdown` into
  `lib/index.js`, `lib/planner-role.js` (both ESM), and `lib/client.js` (the
  loader wrapper described below); `tsc` emits declarations under `lib/types/`.
  The prebuilt `lib/` output ships in the package, so installation runs no
  build. The host bundles inline zod and import only Node builtins or relative
  chunks; the client bundle contains no zod or host code.
- **Host half** (`src/index.ts`, `src/host/plugin.ts`):
  - Exports `name = 'dsh-agentic-software-factory'`, `inject = [webServer,
    workspaceRegistry, agents, subagents, agentPresets, attachments,
    storageDomain, credentials, sessions, subprocess, agentDefaultModel,
    llm]`, and async `apply(ctx, config)` calling `applyHostPlugin`. While any
    injected service is missing, Cordis
    does not activate `apply`; the page's host requests then fail visibly
    instead of falling back to browser-local run execution. `agentDefaultModel`
    is required because root create/resume passes the host default route.
    `sessions` is required because stage child activity is observed through the
    `session/event` feed.
  - Activation order: register presets; open the `software_factory` storage
    domain; read the plugin version once from the package's exported
    `./package.json` and build the `.factory` exporter; build the DSH ports
    (sharing one artifacts adapter and one workspaces adapter with the
    exporter), engine, and `FactoryService`; kick off `engine.recover()` and a
    non-blocking `.factory` backfill; register the owner-only routes. Preset,
    domain, or route registration failure is fatal and rolls back (the route
    registration returns a disposer; the plugin logs diagnostics through the
    `software-factory` logger). A version lookup failure only logs a warning
    and disables `.factory` export; it does not fail activation.
  - One `ctx.effect` disposer owns ordered teardown and runs in reverse
    acquisition order: routes → engine (timers, activations, root handles) →
    project exporter (stops scheduling new exports; in-flight filesystem work is
    not awaited) → storage domain → preset. A failing teardown step is logged
    and the remaining steps still run. A recovery or backfill load failure is
    logged and does not fail activation. `whenIdle()` waits for engine work,
    the startup backfill, and in-flight exports.
  - **Preset and role boundary**: the preset's only plugin is mounted by the
    installed package export `dsh-agentic-software-factory/planner-role` (never a
    file URL). That plugin calls `tools.restrict({ allow: [] })` inside the
    preset scope and disposes the restriction. A stage child therefore has no
    file, shell, network, or delegation tools; it returns its result as JSON in
    its final assistant message. The boundary is enforced by composition, not
    prompt text.
- **Client half** (`src/client.ts`): a classic browser script loaded through
  `window.__ModuleLoader__.load`; React is read from the host module table, not
  bundled. It:
  - registers `zh`/`en` dictionaries under namespace
    `dsh-agentic-software-factory`, the `main` slot panel with key
    `software-factory`, and the matching `sidebar.panellist` icon (same id);
  - does **not** import the v1 run store. It creates the browser-local
    `ProjectStore` and one host run client (`createHostRunClient`) and composes a
    workspace-stores binding whose snapshot is
    `{ workspaceId, workItemStore, hostRunClient }` — a fresh browser-local
    `WorkItemStore` and the host client, or `null`s when disconnected;
  - renders the factory page with the renderer's standard `useWorkspaces`,
    `useSessions`, and `renderFactorySlot` props. The project selector uses
    DSH's own `workspace.picker` Factory, including **Add workspace…**.
  - exposes click-only session navigation through the existing
    `ctx.uiWorkspace.openSession`; no host service is added for navigation.
- **Theme**: the page maps its surfaces, text, and status colours onto DSH's
  `--dsw-alias-*` tokens, so light and dark appearance follow DSH. The factory
  has no theme toggle and no literal palette.
- **Metadata**: `package.json` exports the host entry, `./planner-role`, the
  `./client` script, `./locale/*.json`, `./icon`, and the manifest, with `types`
  conditions pointing at the generated declarations; `icon.svg` is the plugin
  icon.
- **Locales**: `locale/en.json` and `locale/zh.json` provide the plugin title,
  description, and detail-document pointer; the UI dictionaries live in
  `src/ui/locale.ts` and cover every visible string in `en` and `zh`.

## Work Item and host Run model

### Work Item

- `id` (`work-item-<number>`), workspace-local `number`, `title`,
  `description`, and `createdAt`. Work Items are browser-local and per linked
  workspace.
- Its only action is **Run** (or **Run again** once the work item has any run in
  the linked workspace). Run is disabled while a host run for the work item is
  `queued` or `running`, with a note naming that run; a `blocked` run is not
  active, so the work item can be run again.
- The New Work Item form requires Title and Description. **Prompt template** is
  a UI-only authoring aid (default Free-form; Basic inserts a localized Markdown
  scaffold into Description, asking before replacing existing text); the
  template id is never stored or sent anywhere.
- Work Item numbers are workspace-local and increase monotonically.
- Browser key: `dsh-agentic-software-factory.work-items.<workspaceId>`. The
  pre-rename `...issues.<workspaceId>` key is a read fallback only while the
  work-item key is absent; `issue-<number>` loads as `work-item-<number>` and
  the next save writes the new key and removes the old one. Malformed records
  are skipped; storage failures leave the in-memory store working.

### Host Run record

A run is one host `RunRecord` owned and written only by the engine. It holds:
`workspaceId`, `workspacePath`, `id` (`run-<uuid>`), `number`, `workItemId`,
`prompt`, `templateId`/`templateVersion` (2 or 3), `approvalMode` (`auto`), `session`
(`{ mode: 'new', mainSessionId: string | null }`), the template snapshot
(`stages`, `roles`, `completion`), `createdAt`, `state`, `revision`,
`startedAt`/`finishedAt`, `activeStageId`/`activeAttemptId`, `attempts`,
`artifacts` (refs only; optional commit binding/supersession), `events`
(contiguous journal), `blocked`, `lease` (`{ owner, epoch }`), and
`nextFencingToken`. v3 records additionally carry optional `worktree`
(`path`, `branch`, `baseCommit`, `repositoryRoot`), `headCommit`, `verification`
(command snapshot), and `repairRounds`; stages may be `agent`, `checks`, or
`report` with a producer, captures, review decision contract, and repair policy.

- Run states: `queued`, `running`, `awaiting_approval`, `awaiting_decision`,
  `blocked`, `completed`, `failed`, `cancelled`. `queued`, `running`, and
  `awaiting_approval` are **active** (a waiting plan gate blocks another run
  for the same work item and is polled); `completed`, `failed`, and `cancelled`
  are terminal. `blocked` never auto-retries and is not active for conflict
  purposes. `awaiting_decision` remains vocabulary only.
- `number` is allocated from the highest existing host run number for the same
  workspace + work item. Run ids are `run-<uuid>` and cannot collide with legacy
  browser ids (`run-work-item-<n>-<m>`).
- A work item can have at most one active run; the engine rejects a second start
  with `active-run-conflict` before creating a record. Existing-session
  execution is not supported in M1, so no session-claim state is computed.
- Stage attempts carry `id`, `stageId`, `number`, a per-run monotonic
  `fencingToken`, `state`, `inputRefs`, bounded `feedback`, `notBefore`, timing
  fields, `result` (accepted result), `gateResults`, and `failure`.
- The journal (`events`) has contiguous 1-based `seq` and `at` fields and one
  body per committed transition: `run.created`, `run.started`, `run.recovered`,
  `run.blocked`, `run.completed`, `run.cancelled`, `attempt.queued/started/
  passed/failed/blocked/cancelled`, `gate.evaluated`, and `artifact.accepted`,
  each carrying the ids it concerns.

### Read model

The host returns read-only projections (the journal stays in the record):

- `RunSummaryView`: id, number, workItemId, templateId, templateVersion, state,
  activeStageId, createdAt, finishedAt, revision, blocked
  (`{ code, message } | null`), stageCount, passedStageCount, branch,
  baseCommit, headCommit, repairRounds, reviewRequired, and reviewOutcome
  (`pass`/`needs_revision`/`failed`/`pending` or null).
- `RunDetailView` adds prompt, approvalMode, session
  (`{ mode: 'new', mainSessionId }`), stages (`StageView[]`), attempts,
  artifacts (refs), and the snapshotted verification commands.
- `StageView`: id, name, description, output, kind
  (`agent`/`checks`/`report`), state
  (`queued`/`running`/`passed`/`failed`/`blocked`/`cancelled`), attemptCount.
  A stage with a passed attempt is `passed`; an active stage follows its active
  attempt; a cancelled run shows non-passed stages as `cancelled`; a blocked run
  shows non-passed stages as `blocked`; otherwise a failed last attempt is
  `failed` and the rest are `queued`.
- The list is newest first (createdAt, then number, then id descending).

### New run dialog

- **Prompt**: prefilled from the Work Item description, editable; Start requires
  a non-blank prompt.
- **Workflow template**: Light (5 stages) is the default and Full (8 stages) is
  selectable, in catalog order. There is no standalone Plan option for new runs.
  The stage path shows the selected template's stages (Brief / Plan / Implement /
  Test / Deliver, or Brief / Requirement / Design / Plan / Implement / Test /
  Review / Deliver).
- **Approval mode**: Auto (agent) is the default for Light and Full; Human is
  selectable and waits at the plan gate before the Implement stage starts.
- **Session**: New session for this run is the default and the only supported
  choice. The dropdown lists the linked workspace's live sessions (title,
  relative age, Running badge), but choosing any existing session shows "Runs
  must use a new session in this version." and disables Start. No existing-run
  claim is applied in M1.
- The dialog computes `checkStartSupport({ templateId, approvalMode,
  sessionMode })` on every render; the inline reason has `role="status"` and is
  linked to Start. Start is disabled for any unsupported combination, a blank
  prompt, or while a start is in flight. There is no promised next run number.
- Start is async and single-flight: one click burst issues one
  `POST .../runs`. On success the host response is adopted, the run selected,
  list + detail refreshed, the dialog closed, and the view switched to Runs. On
  failure the dialog stays open, the failure clears on the next edit, and the
  typed reason is shown: stale revision ("Refresh and try again"), active-run
  conflict, host unavailable, or a generic start failure. The host re-checks
  the same support rules and types every refusal.
- Closing with the close control, Escape, or the backdrop starts nothing.
  Ctrl/Cmd+Enter starts a supported non-empty run; plain Enter does not. Escape
  closes an open session menu before the dialog.

### Runs view

- Loading note while the list/detail is awaited; empty state "No runs yet" when
  loaded and empty.
- List newest first: run number, work item (or "Work item unavailable"), state,
  template, stage progress, relative age. Selecting a run loads its detail.
- Run panel: run ref, state pill, blocked code label + host message, **Root
  session** fact, Cancel for `queued`/`running`/`blocked`/`awaiting_approval`,
  retired states (`completed`/`failed`/`cancelled`) hide Cancel. Any
  `awaiting_approval` run additionally shows the plan approval panel (tasks
  preview, Approve/Disapprove, one model selector per role used by tasks).
- Pipeline stage steps (tone per state, named aria-label, check mark for
  passed); a selected-stage inspector (position, description, output, attempt
  count; default explicit → active → first).
- Per-stage attempt history: attempt number, state pill, failure code label +
  message, gate outcomes (gate id, artifact/command label, pass/fail pill,
  failing reasons).
- Run facts: template, retained branch, base/implementation commit (short
  digest), repair-round count, the independent-review outcome (Full) or the
  Light no-review statement, and the snapshotted verification commands.
- Accepted artifacts: name, first 8 hex characters of SHA-256, localized byte
  size, and a Superseded marker for evidence replaced by a repair round;
  "No attempts yet." / "No accepted artifacts yet." hints.
- Polling: the controller refreshes list + selected detail every 1500 ms only
  while the last-known list has a `queued` or `running` run. It never computes a
  next stage or writes browser run storage. A failed poll keeps the last good
  view, sets the unavailable/retrying state, and the next poll or Retry
  recovers. An initial load failure shows the banner and does not poll until
  Retry/refresh. Aborts fire on dispose, workspace change, and selection change.
- The legacy notice (one line) appears when the linked workspace has preserved
  browser-local v1 runs (see **Legacy**).

### Active-run rules and cancellation

- Active means `queued` or `running`. `blocked` is not active, never
  auto-retries, stays visible, and can only be cancelled in M1.
- Starting checks support, workspace existence, and the active-run rule before
  creating a record. The engine's global start gate serializes concurrent
  starts; the UI also disables Run for active host runs.
- Cancel requires the newest expected revision. A stale revision is rejected
  before any write (HTTP 409 `stale-revision`). Cancelling a queued/running/
  blocked run marks it `cancelled`, settles the active attempt, clears active
  pointers, blocked reason, and lease, and appends `run.cancelled`; a live
  activation is aborted and disposed. Cancelling a terminal run returns it
  unchanged. Cancelling never touches a DSH session or unrelated work.
- Terminal or blocked runs send the Captain session its final coordination
  notice and keep the root handle live until plugin unload so the Captain
  session stays inspectable in DSH; the root session id stays in the record.
  Any later release (unload or recovery cleanup) gives a pending Captain turn a
  bounded chance to settle first.

## Run pipeline

### Workflow contract

`src/factory/workflow/` is pure. Its public surface: v2/v3/v4 template types,
the startable Light/Full v4 templates, the legacy Light/Full v3 templates, the
preserved Plan v2 template, the startable `WORKFLOW_CATALOG`,
`validateTemplate` / `collectTemplateIssues`, `checkStartSupport`, and the
verification model.

- **Light v4 / Full v4**: Brief (read-only agent planner, outputs `brief.md`) →
  Requirement (Full only; outputs `requirements.md`) → Design (Full only;
  outputs `design.md`) → **Plan** (read-only agent planner, inputs the prior
  planning artifacts, outputs `plan.md`, and declares a `plan` contract so its
  structured result must carry the validated task graph and Implement task role
  profiles) → **Implement** (agent stage with the implementer preset and
  workspace isolation, inputs the planning artifacts plus `plan.md`, a `graph`
  contract, `implementation.md` output plus `implement.diff` git-diff capture
  with a 262,144-byte evidence budget; the engine schedules one fresh child per
  task attempt) → Test (engine checks stage; runs the snapshotted verification
  command gates on the integrated branch, outputs `test-report.md`) → Review
  (Full only; read-only agent reviewer, inputs the planning artifacts plus
  `implementation.md`, `implement.diff`, `test-report.md`, outputs `review.md`
  and a structured `pass`/`needs_revision` decision) → Deliver (engine report
  stage, outputs `delivery.md`). Test and Review repair to Implement with at
  most two rounds. Completion is Deliver's `delivery.md`. Human mode stops at
  the plan gate after Plan and before any Implement task or child starts; Auto
  records an automatic approval.
- **Legacy Light v3 / Full v3**: the same stage paths without the Plan stage
  and without the graph contract; the single implementer child executes the
  implementer stage directly. These runs remain recoverable and executable from
  their snapshots but are not startable.
- **Plan v2** (preserved for recovery): three single-agent, read-only stages,
  all using the `planner` role and preset `software-factory-planner`:
  - **Brief** → `brief.md`: non-empty, max 65,536 bytes, min 300 non-whitespace
    characters; required level-2 sections Problem (≥80), Goals (≥80),
    Constraints (≥40), Success Criteria (≥40).
  - **Requirement** → `requirements.md` (inputs `brief.md`): min 400; sections
    Functional Requirements (≥100), Non-functional Requirements (≥60),
    Acceptance Criteria (≥80), Open Questions (≥20).
  - **Design** → `design.md` (inputs `brief.md`, `requirements.md`): min 600;
    sections Context (≥60), Proposed Design (≥160), Components and Interfaces
    (≥120), Data and State (≥60), Risks (≥60), Validation Plan (≥80).
  - Every stage: one required artifact gate (`<stage>.output`), retry
    `{ maxAttempts: 3, backoffMs: [2000, 8000] }`, limits
    `{ maxAttemptMs: 600000, maxStageMs: 1800000 }`, `onPass` to the next stage
    (Design `onPass: null`). Completion is Design's `design.md`.
- **Start support**: `checkStartSupport` accepts Light or Full + `auto` or
  `human` + `new`; Plan, legacy entries, and unknown templates return
  `unsupported-template`, other refusals `unsupported-approval` /
  `unsupported-session`. Precedence is template → approval → session. The legacy
  Plan v2 and Light/Full v3 entries remain in the display catalog only.
- **Validation** rejects duplicate stage/role/output/gate ids, unknown roles,
  unsupported kind/pattern/isolation, unknown or non-linear `onPass`, inputs not
  produced earlier, outputs without exactly one required artifact gate,
  duplicate artifact-gate targets, stages without a required gate, invalid
  command gates (empty argv, non-positive timeout/output limit, output limit
  above 262,144 bytes), attempt ranges, backoff lengths/values, non-positive
  limits, a stage limit below the attempt limit, invalid completion stage or
  artifact, a non-first entry stage, and v4-only `plan`/`graph` contracts
  (graph contracts belong on an agent stage; `StageKind` has no `graph`).
  Every issue is collected and reported in one `TemplateValidationError`.

### Engine flow

`src/factory/execution/` holds pure records, transitions, prompt builder,
projection, ports, and the `ExecutionEngine` (`createEngine`). **The engine is
the only writer of run records**; every mutation is one persisted record
revision.

1. **Start.** Validate the request (support, non-empty prompt, workspace
   resolution) and acquire the global start gate. Under it, check the active-run
   conflict, compute the next number, create the record `queued` at revision 1
   with `run.created`, and kick the run's drive.
2. **Drive (queued run).** Check capabilities and that the workspace still
   resolves; on failure block with `capability-unavailable` (no root, no
   attempts). Mint a new DSH session id, create the run root with the workspace
   cwd and host default route, compose it under the Captain preset, then commit
   `beginExecution` (running, root id in `session.mainSessionId`, first stage
   active, first attempt queued) and send the Captain its kickoff notice. The
   Captain is the run's main agent: it receives coordination messages but does
   not schedule stages or pass gates.
3. **Promote.** When `notBefore` is reached, promote the queued attempt to
   `running` (startedAt, deadlineAt = min(now + maxAttemptMs, stage idle anchor
   + maxStageMs), `attempt.started`) and arm one run timer. For agent stages the
   time limits are inactivity guards: `maxAttemptMs` is an idle window whose
   deadline starts at promotion and is reset to `now + maxAttemptMs` by
   child-session activity (so activity keeps extending it, with no absolute cap),
   and `maxStageMs` is the stage's idle budget. The stage idle anchor is
   `stageActivityAt` once activity has been observed, otherwise the stage cycle
   start; a brand-new run or attempt has no activity anchor. A retry inherits the
   stage's idle anchor,
   while a repair or a new stage starts a fresh one. Once the stage child starts,
   the host adapter's `watchActivity` reports its DSH `session/event`s; the engine
   persists that activity (throttled) and re-arms the deadline, so a child that
   keeps working is not timed out. A timed-out attempt still aborts its child and
   records `execution-timeout` under the existing retry/block policy. Engine-owned
   stages (`checks`, `report`; no child session) and ports without
   `watchActivity` keep wall-clock limits. Because activity means child-session
   events, one local tool call that emits no session event for longer than
   `maxAttemptMs` is treated as inactivity (tool calls normally emit a start
   event and a result event).
4. **Prompt and activation.** Build the prompt and read/verify accepted input
   artifacts (a hash or byte mismatch fails the attempt). Start one stage child
   under the root: provider `spawn`, delivery `caller`, `agentPreset`: the stage
   role's preset, `maxDepth: 1`, workspace cwd, one text prompt,
   and an abort signal. DSH 0.4 has no output-schema start option; the result
   schema is in the prompt. The activation's `dispose()` always runs (on
   result, failure, timeout, cancel, or dispose).
   For a retry, before building the prompt the engine also assembles a retry
   handoff from the record, superseded accepted artifacts, and the run
   worktree's own HEAD (read through `WorktreePort.head`, never the main
   repository's `inspect` HEAD). It never resumes the prior child session.
   Missing worktree or artifact data becomes a prompt note, not a stage
   failure.
   After a committed non-terminal pass or retry the engine sends the Captain a
   coordination notice (accepted stage content or the failure); this notice is
   best-effort and never gates the run. A terminal or blocked transition sends
   the Captain one final notice and leaves the Captain session live for
   inspection until plugin dispose.
5. **Result.** Await the activation result. A rejected activation or a
   non-`completed` stop reason is `execution-failed`; an inactivity deadline
   firing is `execution-timeout`; a missing or malformed JSON final result is
   `invalid-result`. These never pass a stage. A result that arrives after the
   original wall-clock deadline but while the child has recent activity is
   accepted rather than classified as a timeout. The adapter reads the child's
   final assistant output blocks and accepts one complete JSON object (with an
   optional single surrounding code fence); prose or partial JSON yields no
   structured result. The engine envelope contains `stopReason`, optional
   `structured` (the parsed object), and optional `diagnostic`; transcripts and
   tool output are never inspected as control state.
6. **Gates.** For a `completed` producer, evaluate every required gate, never
   trusting producer prose: artifact gates check the Markdown content; declared
   command gates are re-run through the command port with the declared argv,
   workspace cwd, timeout, bounded output, and abort signal — never a shell, and
   never a result reported by the agent. A command gate passes only on exit
   code 0; timeout, signal, and spawn failure fail. Every gate result is stored
   with bounded evidence.
7. **Artifacts and pass.** If every gate passes, hash each declared output
   (SHA-256 of UTF-8 bytes), store each blob, verify the store's hash and byte
   count, mint `ArtifactRef`s, then commit `recordAttemptPass` with the current
   revision. Blobs always exist before the refs are committed. The transition
   also verifies that the accepted artifacts are exactly the stage's declared
   outputs and every required gate has exactly one passing result — a gate
   cannot be skipped. The final stage additionally requires the completion
   artifact; only then does the run become `completed`.
8. **Failure policy.** `recordAttemptFailure` marks the attempt failed (or
   blocked for producer statuses), applies the retry policy, and appends the
   matching events:
   - repair (`invalid-result`, `gate-failed`, `producer-failed`): next attempt
     queued immediately with feedback;
   - transient (`execution-failed`, `execution-timeout`, `interrupted`): next
     attempt queued at `now + backoffMs[attempt.number - 1]` with feedback;
   - `producer-needs-input` / `producer-blocked`: block immediately with the
     producer's reason;
   - attempt cap reached: block with `attempt-limit`; stage inactivity budget
     exhausted before the next attempt (no child-session activity for
     `maxStageMs`): block with `stage-time-limit`.
   Feedback is the failure message (or code) plus gate reasons, bounded to
   8,000 characters; the UI keeps that bounded value. A blocked run keeps its active stage, clears active
   attempt, lease, and pointers, sets `finishedAt`, and appends `run.blocked`.
9. **Commit and CAS.** Transition results are values, not throws; a rejected
   transition leaves the record untouched. A domain CAS mismatch makes the
   engine re-read and re-evaluate the transition/result against the current
   record; if the attempt is no longer active, the result is discarded. A
   transition that cannot be committed blocks with `invalid-state`.
10. **Cancel.** Under the run queue, apply `cancelRun` with the expected
    revision; abort/dispose a live activation; a late result is stale. Terminal
    runs return unchanged.
11. **Duplicate and stale results.** `acceptExecutionResult(attemptId,
    envelope)` returns `accepted`, `duplicate`, or `stale`. Only the active,
    running attempt can be accepted, and only once (a concurrent duplicate while
    the first acceptance is processing is `duplicate`). An already-settled or
    superseded attempt is `duplicate`; an interrupted or cancelled attempt, an
    unknown attempt, or a never-started queued attempt is `stale`. Neither
    duplicate nor stale writes.
12. **Dispose and idle.** `dispose()` aborts activations, clears timers, and
    releases roots without writing terminal state, so the next activation
    recovers the same interruption. `whenIdle()` resolves when no engine
    mutation and no scheduled timer remain (used by tests and orderly unload).

### Prompt and result contract

- The prompt contains one role's instructions first, then `# Run identity` (run
  id, work item id, template/version, stage name/id and position, role, attempt
  number, attempt id, result identity constants), `# Work item prompt`, `#
  Accepted input artifacts` (each `## <name> (sha256: <hash>, <bytes> bytes)`
  plus full content), `# Required outputs` (name, gate, format, byte maximum,
  non-whitespace minimum, required section outlines), `# Declared gates`, the
  structured-result requirement, and `# Repair feedback` only when a retry has
  no derived context. A retry instead gets `# Attempt context` immediately
  after `# Run identity`: the trigger attempt, bounded earlier-attempt history,
  worktree branch/base/current HEAD, a directive to inspect `git status` and
  `git log` first, immediate feedback, and any degradation notes. After the
  accepted inputs it gets `# Prior attempt evidence (context only)`: the latest
  superseded accepted artifact per relevant name (`review.md` first, then
  `implementation.md`, `test-report.md`, and `implement.diff` as metadata plus
  a commit reference only). This section is explicitly not accepted input and
  cannot satisfy a gate. A short `# Retry reminder` near the end points back to
  it. First-attempt prompts do not include any of these sections.
  The prompt never contains a child transcript, journal events, or gate
  evidence details. Bounds: run prompt ≤ 16,000 code points, each input
  artifact ≤ 65,536 UTF-8 bytes, feedback ≤ 8,000 code points, and prior retry
  evidence ≤ 64,000 code points aggregate (each artifact also subject to the
  65,536-byte input limit); at most the 12 most recent relevant attempts are
  listed.
- The result schema requires `runId`, `stageId`, `attemptId` (exact `const`
  values), `producerStatus` (`completed`/`failed`/`needs_input`/`blocked`), a
  summary, an optional reason, and an `outputs` array of `{ name, content }`.
  Schema construction uses only the DSH-supported keyword subset (object root,
  `type`, `properties`, `required`, boolean `additionalProperties`, `items`,
  scalar `enum`/`const`, exact-one `oneOf`, annotations) — no length keywords.
- Draft validation (code, not schema) enforces exact identities, unknown-field
  rejection, summary/reason bounds (4,000 code points each), completed-output
  completeness (every declared output exactly once, no unknown names), per-
  output content limits (the artifact gate's 65,536 bytes), and a total
  serialized output-content cap of 262,144 bytes. `failed` requires a reason;
  `needs_input`/`blocked` require a reason and may omit outputs.
- An accepted pass stores only the producer status (`completed`), summary,
  output refs, and acceptance time; full result content lives in the artifact
  store.

### Artifacts and gates

- Artifact identity: `id = 'art-' + first 32 hex of
  sha256(stageId + '\n' + name + '\n' + contentSha256)`; `sha256` is the
  lowercase hex SHA-256 of the UTF-8 content; `attachmentId = 'sha256:' +
  sha256`; `bytes` is the UTF-8 byte length. Artifact refs also carry stage and
  attempt ids and `acceptedAt`.
- Blobs are stored through DSH attachments (`saveFile`), verified against the
  engine hash and byte count, read back through the complete attachment stream
  (the store's end-of-stream integrity check runs), and bounded to 262,144
  bytes on read. Run records keep refs only; host paths never enter records.
  Missing and corrupt attachments are distinct typed failures. Retention/GC is
  outside M1: stored objects are never deleted automatically.
- Artifact gates: non-empty, max bytes, whole-artifact non-whitespace character
  minimum, and required level-2 ATX headings (case-insensitive after trimming;
  section bodies end at the next level-1/2 heading; fenced code blocks are
  ignored; required-section minimums). Evidence includes the hash, byte count,
  and each check's result.
- Command gates: declared argv only, workspace cwd, timeout, bounded collected
  stdout/stderr tails (lossy collection reports truncation), a 1,000 ms
  termination grace, caller abort propagation, and spawn-error classification.
  Evidence records argv, cwd, exit code/signal/timeout/truncated excerpt bounded
  to the gate's `maxOutputBytes`.

### Stage-role boundary

The Captain root, the Light/Full planning stages, and the legacy planner preset
use `software-factory-planner`/`planner-role`, whose `tools.restrict({ allow: [] })`
leaves no file, shell, network, or delegation tools; a child returns one JSON
object in its final assistant message (DSH 0.4 removed `structured_output`).

Light/Full implementation and review use dedicated presets.
`software-factory-implementer` mounts
`@deepseek-ai/dsh-tool-fs`, `@deepseek-ai/dsh-tool-fs-search` (with
`sampleOverCapGlobResults: false`) and `@deepseek-ai/dsh-tool-bash`, plus the
installed `dsh-agentic-software-factory/role-boundary` export.
`software-factory-reviewer` mounts `dsh-tool-fs` with write/edit/applyPatch off
and `dsh-tool-fs-search` only. The role-boundary plugin listens to the serial
`agent/created` event and, for agents whose `agentPresets.composedPreset`
matches its configured preset id, filters its allow-list through
`ctx.tools.get(name, agent)` and calls `agent.ctx.tools.restrict({ allow })`
before the first turn. Implementer keeps
bash/read/write/edit/apply_patch/glob/grep/read_image; reviewer keeps
read/glob/grep/read_image. Preset-scope allow-lists cannot name the preset's own
tools, which is why the restriction is applied at agent scope. Delegation pins
approval to `never`; no interactive approval is needed. The root is pinned to
`workspace-write` and the resolved sandbox mode checked. Children receive the
run worktree as cwd (their effective working directory); the implementer child
is the only code-writing role.

### Planning, verification, and repair

Planning is part of the run: Light produces `brief.md` with a read-only planner
stage; Full adds `requirements.md` and `design.md`. The accepted planning
artifacts are passed to Implement (and to the Full reviewer). A user may still
write and commit additional plan files from a DSH session and reference them from
the Work Item prompt; the implementer and reviewer read them from the worktree.
`.factory/config.json` is user-owned and optional. When present it must declare
at least one command; each command has an id, an argv executed without a shell
in the worktree with timeout/output bounds, and optional limits. The working
tree is snapshotted into the run base: the host initializes git when the
workspace has none, and uncommitted changes are captured without moving the
user's branch. When the snapshot has no config, the run has no verification
commands. The resolved command gates are snapshotted into the checks stage at
start.

After Implement passes, the engine commits the worktree onto the run branch and
captures `implement.diff` against the base commit. Test and Review evidence is
bound to that implementation commit; a new implementation pass supersedes the
earlier artifacts. A Test failure or Review `needs_revision` returns to
Implement with bounded feedback (repair rounds capped at two; exceeding the cap
blocks with `repair-limit`). Each retry prompt reconstructs the handoff from the
record and worktree HEAD: the prior implementation notes, diff metadata,
test/review evidence, and full `review.md` findings (within the retry budget)
are attached as context only, so the agent starts from the existing work
without those artifacts becoming accepted inputs or satisfying gates. A
completed run fast-forwards the branch the
workspace started on to the implementation commit when that is a clean, safe
fast-forward, so the delivered folders and Markdown files appear in the project
folder; otherwise the run branch is retained with a diagnostic. The branch is
always kept; the worktree is removed after completion, and blocked/failed/
cancelled runs retain both. Publication never creates a merge commit or
force-pushes, and changes nothing when the workspace is dirty or has moved on.

## Host integration

### DSH services

`src/index.ts` injects `webServer`, `workspaceRegistry`, `agents`, `subagents`,
`agentPresets`, `attachments`, `storageDomain`, `credentials`, `sessions`,
`subprocess`, and `agentDefaultModel`. `sessions` supplies the stage child `session/event`
activity feed used for inactivity deadlines. `permissionPresets` and
`sandboxPolicy` are read as optional host services and are required by the
Light/Full capability preflight. The host entry exposes `name`, `inject`, and
async `apply(ctx)`. The host route prefix is registered through `ctx.webServer` with
`auth: 'required'`; navigation (`uiWorkspace.openSession`) is a client-only
existing capability, not a host service.

### Storage

- Domain: `software_factory`, version 2, layout `per-record`, tables `runs` and
  `github_connections`; `compatibleVersions: [1]` keeps existing run records
  readable. The runs value schema is a strict zod 4.6.6 mirror of `RunRecord` with a
  compile-time alignment check; v3 kinds/producer/captures/review/repair and the
  optional worktree/commit/verification/repair-round fields are additive, and
  `templateVersion` accepts 2 and 3 so old documents keep loading. `invalidRecords` is deliberately not set (the
  rejecting default): well-formed stored records that fail the schema reject at
  open.
- Keys: `<workspaceId>_<runId>`, validated against
  `/^[a-zA-Z0-9_-]+$/` in the adapter before any table call; run ids
  (`run-<uuid>`) and DSH workspace ids keep the key safe.
- Backend: the default DSH storage route (`storageDomain` with `backend: json`,
  `routes` unset), backend `storage-json`, root `$DSH_HOME/storages`. Each run
  is one document at `storages/software_factory/runs/<key>.json` with shape
  `{ "version": 2, "record": { ... } }`; no whole-unit file is written. Keep
  records small and refs-only because each put rewrites the whole record
  document.
- Adapter writes (`src/host/records.ts`): every `create`/`update` parses the
  complete record with the run schema before touching the table; an invalid
  attempted write never reaches the table. `create` checks absence (`get`) then
  `put` (create-only; an existing key raises `run-already-exists`). `update`
  checks workspace/id identity and performs one CAS `table.update` on the stored
  revision (stale → `stale-revision`, no put, state unchanged; missing key →
  domain `missing-key`, never an upsert). `loadAll` parses every present record
  — an invalid stored record rejects loudly rather than being skipped.
- **Accepted M1 limitation (`storage-json` `per-record`).** Malformed JSON and
  documents stamped with an unaccepted version are read as **absent** records by
  the backend: the domain opens, the run is absent from host state, and the
  file remains on disk untouched. There is no integrity layer around this and it
  is not surfaced as an error. This was observed in S2 and again in T2.8
  (malformed and version-2 documents read as absent after restart; host booted;
  bogus run ids returned 404; files untouched). Well-formed, version-1 documents
  whose record fails zod still reject at open (`invalid-record`), as S2 showed.

### Workspace project record (`.factory`)

DSH storage is the authoritative history (run records, journal, attempts,
gate evidence, sessions, attachment blobs). The selected local workspace gets a
derived, reviewable project record that proves the project was run with this
plugin and carries copies of its accepted Markdown artifacts:

```text
<workspace>/.factory/
  project.json
  runs/<runId>/manifest.json
  runs/<runId>/artifacts/<name>
```

- **Pure model** (`src/factory/project-record/`): `buildProjectRecord` /
  `projectRecordSchema`, `buildRunManifest` / `runManifestSchema`,
  `validateExportPaths` (rejects separators, traversal, absolute paths, hidden
  segments, duplicate names, and unsafe ids), deterministic
  `serializeFactoryJson` (`JSON.stringify(value, null, 2) + "\n"`), and the
  eligibility predicates. No Node, DSH, DOM, or timer imports; no fields are
  added to run records and no new DSH table is created.
- **Formats.** `project.json` holds `schemaVersion: 1`, `factoryProjectId`
  (`prj_<uuid>`), `plugin`, `pluginVersion`, and `createdAt`. Each
  `manifest.json` holds the same schema/identity/plugin fields, the run
  identity (`id`, `workspaceId`, `workItemId`, template/approval, `state`,
  `revision`, `createdAt`, `finishedAt`), declared stage order, gate outcomes
  only, and accepted artifacts in acceptance order (`id`, `name`, `format`,
  `stageId`, `attemptId`, `sha256`, `bytes`, `path`, `acceptedAt`). The
  manifest is deterministic (stable key order) and never includes prompts,
  transcripts, tool logs, attempt results, session ids, gate reasons/evidence,
  attachment ids, or absolute host paths. `path` is authoritative.
- **Identity.** `project.json` is the only `.factory` data that cannot be
  rebuilt from DSH. `createProjectExporter` (`src/host/project-export.ts`)
  claims it with an atomic create-if-absent write through a small
  `ProjectFilesPort` (Node adapter: temp file in the destination directory then
  rename; exclusive create uses link/O_EXCL) and adopts an existing valid file.
  A malformed or foreign file is never overwritten: the export aborts with a
  diagnostic. Deleting `project.json` starts a new project id; copying a
  repository duplicates it (no fork detection in this slice).
- **Export** (`src/host/project-export.ts`): resolves the workspace directory
  live through the workspaces adapter (never `record.workspacePath`); reads and
  verifies every accepted artifact body from the artifacts adapter (SHA-256 and
  byte count) before writing anything; writes each body atomically, skipping
  identical bytes; writes `manifest.json` last. Exports are serialized per
  workspace, coalesced by revision through the record itself, and idempotent.
  Every failure is reported through the diagnostic callback and swallowed.
- **Trigger** (`src/host/records.ts`): `createExportingRecordsAdapter` wraps
  the validated CAS records adapter; `loadAll`/`create` delegate, and `update`
  delegates first and only after a successful write schedules `exportRun(next)`
  when the accepted artifact set grew or the run reached a stopped state
  (`blocked`, `completed`, `failed`, `cancelled`). The engine stays the only
  record writer and its contract is unchanged. `exportRun` failures can never
  reject the record commit.
- **Startup backfill** (`src/host/plugin.ts`): after the domain opens, the
  plugin kicks off `reconcile(records.loadAll())` without awaiting it. It
  exports every stopped run (even one with no accepted artifacts) and every
  live run that already has accepted artifacts, repairing missing or
  mismatched `.factory` files from DSH without rerunning the run. A load
  failure is logged.
- **Version.** `src/host/plugin-version.ts` reads the plugin version once at
  activation through the package's public `./package.json` export
  (`createRequire(...).resolve('dsh-agentic-software-factory/package.json')`),
  so the prebuilt bundle and an installed profile never rely on a hardcoded
  version and do not go stale if only the package version changes.
- **Limitations.** Local workspaces only (host `fs` writes ignore DSH
  tool/sandbox policy and do not reach remote/SSH environments; the writer is
  behind a port for a later `ctx.fs`/remote implementation). The `.factory`
  directory is not added to `.gitignore` automatically; the README documents
  the recommended commit/ignore split. Work Items and the browser project link
  remain browser-local; code/diff exports, UI export status, retention/GC, and
  fork detection are out of scope.

### Routes

One prefix route at `/software-factory` with `auth: 'required'` (no cookie/bad
cookie is refused at DSH admission with 401 before the handler). The pure
`handleRequest(service, request)` seam takes `{ principalKind, method, path,
body }` and returns `{ status, headers, json, text }`; a Node adapter reads the
admitted peer and the bounded request body and writes the response. The route
layer only calls the `FactoryService`; it never imports or writes run storage.

| Method | Path | Success | Notes |
| --- | --- | --- | --- |
| GET | `/software-factory/workspaces/:workspaceId/runs` | 200 `{ runs: RunSummaryView[] }` | newest first |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId` | 200 `{ run: RunDetailView }` | workspace-scoped |
| POST | `/software-factory/workspaces/:workspaceId/runs` | 201 `{ run: RunSummaryView }` | body `{ workItemId, prompt, templateId, approvalMode, session: { mode }, delivery?, title?, roleModels? }` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/cancel` | 200 `{ run: RunSummaryView }` | body `{ expectedRevision }` |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/plan-decision` | 200 `{ run: RunSummaryView }` | approve / request_changes / reject bound to the plan hash |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/plan-models` | 200 `{ run: RunSummaryView }` | pending plan role→model mapping |
| GET | `/software-factory/workspaces/:workspaceId/runs/:runId/artifacts/:artifactId` | 200 Markdown text | `text/markdown; charset=utf-8`; artifact must belong to the run |
| GET | `/software-factory/workspaces/:workspaceId/agent-support` | 200 `{ agentSupport }` | host presets, model catalog, default route |
| GET | `/software-factory/workspaces/:workspaceId/github` | 200 `{ github }` | gh/auth/account, remote repository, branch list |
| GET | `/software-factory/github/auth` | 200 `{ auth }` | signed-in account metadata (never the token), device-flow availability, default clone parent |
| POST | `/software-factory/github/auth/device` | 200 `{ flow }` | start the OAuth device flow |
| GET | `/software-factory/github/auth/device/:flowId` | 200 `{ flow }` | host-side flow state |
| POST | `/software-factory/github/auth/device/:flowId/cancel` | 200 `{ flow }` | stop polling |
| POST | `/software-factory/github/auth/pat` | 200 `{ auth }` | body `{ token }`; validate and store a PAT, never echoed |
| POST | `/software-factory/github/auth/disconnect` | 200 `{ auth }` | delete the stored credential record |
| GET | `/software-factory/github/repos?page=N` | 200 `{ repositories, page, hasMore }` | accessible repositories, one page at a time |
| POST | `/software-factory/github/repos` | 201 `{ repository }` | body `{ name, description?, private? }`; personal repository, `auto_init: false` |
| GET | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | stored link plus live git state |
| PUT | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | body `{ owner, repo, replaceRemote?, initGit? }`; set origin and store the link |
| DELETE | `/software-factory/workspaces/:workspaceId/github/connection` | 200 `{ connection }` | forget the link; git state untouched |
| POST | `/software-factory/github/clones` | 202 `{ job }` | body `{ owner, repo, parentDirectory, directoryName? }`; start a clone |
| GET | `/software-factory/github/clones/:jobId` | 200 `{ job }` | clone job state |
| POST | `/software-factory/workspaces/:workspaceId/runs/:runId/delivery` | 200 `{ run: RunSummaryView }` | retry push/PR delivery for a completed PR-mode run |

- Owner-only: the handler requires `principalKind === 'owner'`; a missing or
  non-owner principal gets 403 `forbidden` before any path, body, or service
  work. The Node adapter also refuses non-owner peers before reading a body.
- Request validation: JSON bodies must be JSON objects with exactly the
  documented fields (zod strict objects); unknown fields and wrong/missing types
  are 400 `invalid-input` with a field path; malformed or empty JSON is 400
  `invalid-json`; the body is capped at 32 KiB of UTF-8 bytes. Cancel requires
  an integer `expectedRevision`. Path ids are URL-decoded; unknown methods and
  paths return 404 `not-found` without touching the service.
- Responses: JSON bodies or Markdown text; `Cache-Control: no-store` on every
  response, including errors. Errors use `{ "error": { "code", "message",
  "field"? } }`. Unexpected failures become a safe 500 `internal` without
  leaking messages or paths.
- Error codes and statuses: `invalid-input` 400, `invalid-json` 400,
  `forbidden` 403, `workspace-not-found` / `run-not-found` / `artifact-not-found`
  / `not-found` 404, `active-run-conflict` 409, `stale-revision` 409,
  `unsupported-template` / `unsupported-session` / `unsupported-approval` 422,
  `github-preflight` / `github-unavailable` / `github-not-git-repo` /
  `github-clone-failed` / `github-device-flow-unavailable` 422,
  `github-auth-required` 401, `github-insufficient-permission` 403,
  `github-flow-denied` 403, `github-repo-not-found` 404,
  `github-flow-not-found` 404, `github-remote-conflict` 409,
  `github-clone-destination-exists` 409, `github-flow-expired` 410,
  `github-rate-limited` 429, `github-credential-store-unavailable` 503,
  `internal` 500.
- Artifact reads enforce run and workspace ownership before touching the blob;
  a missing or corrupt blob is a 404 `artifact-not-found` or a safe 500
  `internal` (the corrupt detail is not leaked).

### GitHub delivery and workflow role models

- **Account sign-in.** `POST .../github/auth/device` starts an OAuth device flow
  (the OAuth App client id comes from plugin config `githubClientId` or
  `DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID`; absent hides the button and keeps the
  PAT fallback). The host polls GitHub at the returned interval and honors
  `slow_down`; one flow lives in memory only, so a restart drops it. A token
  from the flow or from `POST .../github/auth/pat` is validated with `GET /user`
  and stored as a `grant` credential record keyed
  `dsh-agentic-software-factory/github`. Reads are per operation; a 401 deletes
  the record and returns `github-auth-required`. Views never contain the token
  or a device code.
- **Repositories and connection.** Repository lists use the authenticated
  account's accessible repositories and GitHub's Link-header pagination; a
  create is personal-only with `auto_init: false` and maps a 422 to a `name`
  field error. Connect verifies the repository through `GET /repos/{owner}/{repo}`,
  resolves the git root (a nested workspace operates on the real root), and only
  adds or replaces `origin`; a conflicting origin needs `replaceRemote`, and a
  non-git workspace needs `initGit` to run `git init -b main`. Other remotes
  are untouched and connect never pushes, pulls, or fetches. The link record is
  stored after git succeeds; unlink deletes only the link.
- **Clone.** A clone validates an absolute parent plus one safe folder segment,
  refuses an occupied destination or one overlapping an existing workspace,
  creates the destination exclusively when absent, and clones through an
  ephemeral `GIT_ASKPASS` helper whose token comes from the child environment
  (never argv, the remote URL, or `.git/config`). Success registers the folder
  as a workspace and stores the link; a registration failure keeps the clone
  and reports its path. Failure removes only the destination this operation
  created. Jobs are in memory; disposing the service marks running jobs
  interrupted.
- **Legacy issue data.** Work Items and run records that still carry the old
  optional `githubIssue` / `run.github.issue` fields keep loading, but the UI,
  prompts, and PR delivery ignore them. No route fetches or previews issues.
- **Delivery modes.** `run.delivery.mode` is `local` (default) or `github-pr`.
  PR mode requires a clean, checked-out workspace with a commit, a detected
  remote, an authenticated `gh`, and an available base branch. It does not
  fast-forward the local branch; instead the host pushes the retained run branch
  (no force), lists an existing PR for that head, and either edits it or creates
  a new PR. Delivery failures are recorded as `run.github.delivery` on the
  completed run and are retried through `POST .../runs/:runId/delivery`; the code
  run stays completed. The PR title comes from the supplied Work Item title (or
  the prompt first line); the bounded body summarizes accepted artifacts,
  verification commands.
- **Availability.** `GET .../github` reports `gh` installation/authentication,
  account/host, the detected remote `owner/repo`, the current branch, and
  candidate base branches. No token is stored in the run record, `.factory`,
  browser storage, or URLs; diagnostics redact URL credentials. There are no
  reviewer/assignee/team/org controls.
- **Workflow role models.** `GET .../agent-support` returns the host presets,
  model catalog, and default route. The start body may include
  `roleModels: { planner?, implementer?, reviewer? }`; each key is validated
  against that catalog and stored as `run.agentModels`. Stage attempts for those
  workflow roles pass the selected model; task-role models remain the plan's
  `roleModels` selected at the gate.

### Adapters

- **Agent** (`agents.ts`): `createRoot({ sessionId, workspaceId, cwd })` calls
  `ctx.agents.create({ sessionId, meta: { cwd }, agentOptions:
  ctx.agentDefaultModel.currentSelection() })`, attaches the new session to the
  workspace (`workspace.attachSession(sessionId)`), and holds the handle;
  failure rejects (the engine blocks `root-unavailable`).
  `resumeRoot(sessionId)` first checks `ctx.workspaceRegistry.archivedSessionIds`
  and returns `unavailable` for archived sessions (raw DSH resume would
  succeed), then calls `ctx.agents.resume({ resumeSessionId, agentOptions:
  currentSelection() })`; failures and archived/missing sessions return
  `unavailable` and never create a replacement. `releaseRoot` disposes the held
  handle and tolerates repeated release. `checkCapabilities` requires the
  `spawn` provider's `agentPreset` and `depthLimit` capabilities. `startStage`
  gates on capabilities and a held root, then calls
   `ctx.subagents.startActivation(...)` with provider `spawn`, delivery
   `caller`, the stage role's preset (planner, implementer, or reviewer),
   maxDepth 1, workspace cwd, one text
   `ContentBlock`, and the abort signal passed through (DSH 0.4 has no
   `outputSchema` option). It parses one complete JSON object from the child's
   final assistant output (a single surrounding code fence is tolerated), maps
   only `stopReason`/`structured`/`diagnostic` (never a transcript as control
   state), and always disposes. It implements `watchActivity(childSessionId,
   listener)` by subscribing to the `sessions` event feed and forwarding only
   events for that child session; the engine uses it for inactivity deadlines.
- **Artifacts** (`artifacts.ts`): `put` UTF-8 encodes, hashes, calls
  `ctx.attachments.saveFile({ data, name })`, verifies the returned
  `attachmentId === 'sha256:' + hex` and byte count, and returns
  `{ sha256, bytes, attachmentId }`; never calls `fileHostPath`. `get` builds a
  metadata-only `FileAttachmentRef`, consumes the complete stream, bounds the
  read to 262,144 bytes and the ref's declared bytes, and maps keys to
  `artifact-not-found`, `artifact-corrupt`, `artifact-read-failed`,
  `artifact-too-large`.
- **Commands** (`commands.ts`): `ctx.subprocess.spawn` with explicit argv, cwd,
  stdio stdin `ignore` and bounded stdout/stderr (`maxBytes`), a 1,000 ms
  grace, and a signal combining caller abort and the gate timeout; collects
  tails with lossy/truncation flags; classifies `timedOut`, outcome signal, and
  spawn failures (sync throw, rejected outcome, pre-aborted signal, invalid
  input). No shell and no env override.
- **Workspaces** (`workspaces.ts`): `ctx.workspaceRegistry.get(id)` plus
  `environments.mainDirectory(workspace.defaultEnvironmentId)` → the main
  directory or null (the engine then blocks or refuses). New roots are attached
  to the workspace via `attachSession`.
- **Clock / ids / hash**: system clock and timers; UUID-based `run-<uuid>`,
  `attempt-<uuid>`, plain UUID root session ids, and a stable `owner-<uuid>`
  per adapter; Node `crypto` SHA-256 (lowercase hex).

### Recovery

`engine.recover()` runs at plugin activation (not awaited by activation). It
loads every run record and, for each persisted `queued`/`running` run it does
not already own:

1. If a root session id is persisted: `resumeRoot(sameId)` with the host
   default route. An archived or unresumable root (or a rejected resume call)
   blocks the run with `root-unavailable` (`run.blocked`, no `run.recovered`,
   no replacement root) and records the interrupted attempt outcome. The
   adapter checks `archivedSessionIds` before resume.
2. Otherwise (queued run with no root yet): proceed.
3. Take a new lease `{ owner: ids.owner(), epoch: previous + 1 }` and apply the
   recovery transition: a persisted `running` attempt becomes `failed` with
   `interrupted` and follows the retry policy (backoff; attempt cap still
   applies and can block with `attempt-limit`); a persisted `queued` attempt is
   left for the scheduler; `run.recovered` is appended with the interrupted
   attempt id (null for a queued run lease takeover).
4. Kick the run's drive. Passed stages are never rerun; only the interrupted or
   queued stage continues.
5. Persisted `blocked`, `completed`, `cancelled`, and `failed` runs are ignored.
   Old activations are never live; their results are stale and write nothing.
   A recovery transition/result failure that cannot commit blocks with
   `invalid-state`. Plugin dispose aborts activations without writing terminal
   state, so the next activation recovers the same interruption.
6. Recovery does not hold activation/HTTP: the runs load asynchronously. A load
   failure is logged; subsequent engine calls surface `storage-failed`.
7. Alongside recovery, activation kicks off the `.factory` backfill described
   under Workspace project record. Terminal records are exported/repaired even
   though recovery ignores them; export failures are diagnostics only.

## Client wiring

- `FactoryShell` reads the project link, workspace link, WorkItems store,
  session list, and host runs. It renders the top navigation (brand, Work
  Items/Runs, project selector), the selected view, and the modals.
- `useHostRuns(client, workspaceId)` wraps the framework-free
  `createHostRunsController`: one controller per client/workspace, started and
  disposed by the hook, read via `useSyncExternalStore`. Snapshot fields:
  `workspaceId`, `runs`, `selectedRunId`, `detail`, `loaded`, `loading`,
  `detailLoading`, `unavailable`, `retrying`, `error`; actions `selectRun`,
  `refresh`, `startRun`, `cancelRun`.
  - Requests are same-origin GET/POST with `cache: 'no-store'`; ids are
    `encodeURIComponent`-encoded; the client reads the five documented routes
    (list, detail, start, cancel, artifact). `HostRunClientError` carries the
    envelope code/status/field plus `network`, `invalid-response`, and
    `aborted`.
  - Polling every 1500 ms only while the last-known list has a `queued` or
    `running` run; it refreshes list + selected detail. Start/cancel adopt the
    host response, select the run, and immediately GET list + detail. Failed
    commands throw and leave state untouched; a failed poll sets
    `unavailable`/`retrying` and keeps the last good view; an initial-load
    failure does not poll and recovers via `refresh`. Dispose abort in-flight
    list/detail/command requests; a selection change aborts the previous detail
    request.
- The Work Items view consumes host run summaries only to disable Run while an
  active (`queued`/`running`) run exists and to choose Run / Run again; Work
  Items themselves remain browser-local.
- The Runs view renders host list/detail, never computes stages, and never
  writes run storage.
- The legacy count comes from `readLegacyRunCount(workspaceId)`, which reads
  `dsh-agentic-software-factory.runs.<workspaceId>` (read-only, storage denial
  counts as none) and returns the length of a JSON array. The value is not
  modified, removed, imported, or executed.
- The session catalogue is pure and reads DSH live state (`sessionIds`,
  `archivedSessionIds`, `useSessions`); **Open session** calls DSH's existing
  `uiWorkspace.openSession` only on click. No title or existence is stored.

## Legacy

- **v1 browser runs**: older records under
  `dsh-agentic-software-factory.runs.<workspaceId>` are preserved untouched. The
  v1 run domain and browser repository remain in the tree (`src/factory/run/`,
  `src/ui/run/browserRunRepository.ts`) for preserved records and their tests,
  but the live page no longer composes them. The Runs view shows one notice
  ("Earlier browser-local runs are preserved in this browser but are not shown
  or executed.") when the count is non-zero; it never lists, imports, migrates,
  writes, removes, or executes them. There is no migration of legacy runs.
- **Work Item legacy**: the `issues` key is a read-only fallback for Work Items
  only, and saving work items writes the new key (see above). Legacy run ids
  created by that earlier slice (`run-work-item-<n>-<m>`) are not host run ids
  and never collide with `run-<uuid>`.
- **Project link and Work Items** remain browser-local per workspace; **runs**
  live in host storage. Unlinking/relinking a workspace keeps host runs
  visible again through the host; work items are browser-scoped.

## Verification status

Records and raw results live in `system_planning/`:

- **S1a** (`spikes/S1a-run-root.md`): PASS on DSH 0.3.0-rc.5. Owned root create
  with generated session id + workspace cwd; caller-delivery spawn child with
  output schema returns a typed structured result; root resume after host
  restart by persisted id; missing root rejects; archived root is detectable
  via the registry's archived session set (raw resume still succeeds, so the
  adapter gates on it); released handle leaves a durable resumable session;
  auto-resume does not restore unprompted roots and is not relied on.
- **S1b** (`spikes/S1b-role-boundary.md`): PASS on DSH 0.3.0-rc.5. With the
  preset's `tools.restrict({ allow: [] })`, the child's visible tools were only
  `structured_output`; a globally registered probe tool and real
  subagent/delegation tools were hidden and not callable; the boundary is
  compositional. DSH 0.4 removes the provider `structured_output` tool and the
  factory preset leaves no tools; see the migration record.
- **S2** (`spikes/S2-storage.md`): PASS with the accepted limitation described
  under Storage. Durable per-record open/put/update/restart, serialized updates,
  revision CAS via `table.update`, rejecting well-formed schema-invalid records
  at open, key rule, and the malformed/foreign-version read-as-absent behavior
  were observed.
- **S3** (`spikes/S3-artifacts.md`): PASS. `saveFile` returns
  `sha256:<hex>` equal to an independent hash of the bytes; `readFileStream`
  returns byte-identical content; objects survive plugin reload and host
  restart; missing/corrupt attachments fail with stable codes; objects live
  outside session logs with no automatic GC and no generic-file admission cap
  observed (8 MiB accepted).
- **S4** (`spikes/S4-routes.md`): PASS for the Web client (owner 200, no-cookie
  401, non-owner 403); **Desktop unverified**.
- **DSH 0.4.0-rc.1 migration and smoke** (`spikes/DSH-0.4-migration.md`, the
  0.4 section of `spikes/M1-host-verification.md`,
  `spikes/M1-host-verify/results-0.4.0-rc.1/`): PASS. The plugin migrated from
  the removed subagent structured-output API to strict final-output JSON
  (engine validation unchanged) and from `Workspace.path` to the environment
  main directory; run roots attach to their workspace. `npm run verify` is
  green at 394 tests; the packed-bundle smoke on DSH 0.4.0-rc.1 passed 18/18
  checks, including a real Web UI Start click and completed Plan run, restart
  recovery without rerunning Brief, artifact reads, refusals, installed
  `planner-role` resolution, and the storage limitation. Limits: Desktop
  unverified; the Runs view still showed `Root session: Session unavailable`
  for programmatic roots (real Open-session remains VM-covered).
- **T2.8 real-host smoke (DSH 0.3.0-rc.5, historical)** (`spikes/M1-host-verification.md`,
  `spikes/M1-host-verify/results/smoke-result.json`, 18/18 checks): PASS. In a
  disposable profile with the packed `0.1.0` tarball installed via
  `dsh plugin add` (not linked), a real Plan run was started by clicking **Start
  run** in the actual page (one POST, completed 3/3 stages, three artifacts,
  unreviewed note), a second run was SIGKILLed mid-Requirement and recovered on
  host restart without rerunning the passed Brief stage, typed refusals were
  returned by the host and shown inline in the UI, artifacts read with matching
  hashes/bytes, the installed `planner-role` export resolved through the live
  preset registry, and the storage limitation was observed. Limits: Desktop
  unverified; the real Runs view showed `Root session: Session unavailable <id>`
  for the programmatic roots because the seeded workspace's session account did
  not surface them (the root exists, resumes, and releases; live title/Open
  session from a real Runs view is unverified and covered by VM fixtures);
  account/credential console and stderr noise came from the copied credential,
  not the plugin.
- **T3.5 UI verification (DSH 0.3.0-rc.5, historical)** (`verification/T3.5-ui-verify.md` and
  `T3.5-ui-verify/`): PASS for the VM-harness checks (built client through the
  real module-loader envelope; entry/slot integrity with zero console output;
  loading/empty; failed-poll retention and retry; Start/Cancel one command +
  refresh with zero run-storage writes; read-only legacy notice; built client
  against the real owner-only route/app/projection/cancel transition over a fake
  engine) and the real page states (empty, loading, active, completed, blocked,
  cancelled, host-unavailable, legacy notice). T3.5 did not click Start on the
  real page (T2.8 did); active/loading/unavailable used CDP fixtures and
  deliberate failures; Start's one-command behavior was verified in the VM
  harness.
- **T4.1 verify gate**: `npm run verify` green — typecheck, lint, build, 16
  static checks, and 394 tests (0 failures), with the invariant coverage added
  for malformed-result caps, concurrent duplicate acceptance, superseded-attempt
  results, and no-replacement root recovery.
- **`.factory` project-record slice**: `npm run verify` green — typecheck,
  lint, build, 16 static checks, and 425 tests (0 failures). Coverage includes
  the pure project/manifest model and path/eligibility rules
  (`tests/factory-project-record.test.mjs`), the exporter over temp workspaces
  (identity claim/adoption, exact bytes, no-op and revision re-export, stale
  repair, malformed-identity refusal, concurrent claims, diagnostics, path
  containment, `whenIdle`/`dispose`, `tests/host-project-export.test.mjs`),
  startup backfill/`whenIdle` and version lookup
  (`tests/host-plugin.test.mjs`), and a real-engine Plan run exported to
  `.factory` (`tests/host-composition.test.mjs`). The packed tarball was
  extracted in a temporary directory (not installed into a profile), its
  `package.json` version changed, and the built host bundle logged that changed
  version at activation, confirming the runtime `./package.json` lookup.

Verification limits carried forward: Desktop is unverified (no Desktop host in
this environment); live title/Open-session for a real programmatic root in a
real Runs view (0.3 and 0.4); the prompted Captain session's real-host smoke
(this revision is covered by engine and host-adapter tests, not yet by a
recorded real-host run); the accepted storage-json malformed/foreign-version
limitation; the `.factory` record's local-workspace-only limitation (it does not
reach remote/SSH environments and is not verified against a real host in this
slice); the functional scope below.

## Real-host smoke after the refactor

The final packed build (DSH 0.4.0-rc.1) was installed into a disposable Web
profile and exercised end to end: Light success, Light verification failure →
repair, Full `needs_revision` → repair → re-review → deliver, SIGKILL/restart
recovery with worktree reattachment, cancellation, old Plan v2 recovery on an
upgraded profile, `.factory` export, UI template/review/branch display, and the
implementer/reviewer tool allow-lists. All passed; see
[LF-real-host-smoke.md](../system_planning/verification/LF-real-host-smoke.md).
An earlier pre-fix smoke exposed that optional host services must be read with
`ctx.get(...)` outside `inject`; that fix was retested. Desktop/Windows remains
unverified, and the smoke fixtures lived under `/tmp` (the workspace-write temp
grant is a documented caveat, not a hard boundary).

## Current scope

This version ships: the native tab and theme-aware page; the project link;
browser-local Work Items with the prompt-template aid; the New run dialog (Light
default, Full selectable, typed start refusals for unsupported approval/session
choices, async single-flight start, no promised number); host-owned runs in the
durable `software_factory` domain with the Light/Full v4 engine (isolated git
worktrees and retained branches, plan-gate approval, task-graph Implement with
fresh child per task attempt, per-task worktrees, merge + combined retest,
engine-owned verification and delivery, read-only Full review, commit/diff
capture, repair rounds, evidence
supersession, artifact gates, command gates, content-addressed artifacts,
retries/backoff/caps, typed blocks, cancellation, journal, leases, fencing,
recovery); the owner-only routes and DSH adapters (Captain root, role presets
with agent-scope tool boundaries, default-route root create/resume,
content-addressed attachments, argv command gates, direct-git worktree adapter,
`.factory/config.json` reader); the host-backed Runs view (polling, run facts
including branch/review/verification, attempts, gate outcomes, artifacts with
supersession, Captain session, cancel); the read-only legacy notice; the derived
workspace project record under `.factory` (identity, deterministic manifest with
v3 branch/commit/review/verification metadata, current accepted Markdown/diff
artifacts, startup repair, user-owned config/plan untouched); and `en`/`zh` copy.

**Out of scope** (per the refactor plan): project planning documents outside run
artifacts, a third template, parallel implementation beyond the task graph, general automatic merging
beyond the safe fast-forward publish, pull requests,
existing-session execution, human approval beyond the single plan gate,
parallel brief/requirement/design, a pause control, durable Captain decision
requests, Agent Teams, SSE push, an artifact content viewer beyond the
referenced route, an event browser, per-task model overrides, Work Item export,
and migration of legacy browser runs. The legacy Plan template remains only for
recovering old runs; the planner preset is also used by the planning stages of
Light and Full. The derived `.factory` record does not
replace DSH history. The engine assumes one host process owns a run; the record's
revision, lease, fencing token, and CAS keep the door open for a later
multi-process lease without changing the format. The Captain receives
coordination notices and replies but has no decision or gating authority.

## Compatibility

Built for DeepSeek Harness 0.4.0-rc series (`engines.dsh: ^0.4.0-rc.1`),
developed and verified against DSH 0.4.0-rc.1 with Node v24.24.0 (host and
client type packages at 0.4.0-rc.1, Cordis 4.3.0), and zod 4.6.6 (the
running installation's version, bundled into the host entries). The 0.3.0-rc.5
design and smoke evidence remains in the historical spike records. It uses the
`slots`, `locale`, `sidebar.panellist`, and workspace client contracts, the
standard `useSessions` prop, and `uiWorkspace.openSession`; host-side it uses
prefix routes, `workspaceRegistry`, `agents`, `subagents`, `agentPresets`,
`attachments`, `storageDomain`, `sessions`, `subprocess`, and `agentDefaultModel`.

The `.factory` writer uses Node `fs` against local workspace directories
through a filesystem port; it is not a remote execution path.

## Install (not performed by this repository)

The npm package is not published yet. From a local checkout:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-agentic-software-factory
```

Or use the Web GUI **Plugins → Add plugin** flow and enter the absolute path.
When published, the package name is `dsh-agentic-software-factory`:

```sh
dsh plugin --profile web add dsh-agentic-software-factory
```

The prebuilt `lib/` ships with the package, so installation runs no build.
