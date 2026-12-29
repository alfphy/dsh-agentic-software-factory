# dsh-agentic-software-factory

A DeepSeek Harness plugin that adds a native **Software Factory** workspace tab
to the Web UI and a host-side run pipeline behind it.

The factory page connects to one DSH workspace through a project selector and
remembers that link. It provides **Work Items** and **Runs** views. Work Items
stay browser-local; **Runs are host-owned** and execute the built-in **Light**
(Brief → Plan → Implement (task graph) → Test → Deliver) or **Full** (Brief →
Requirement → Design → Plan → Implement (task graph) → Test → Review → Deliver)
workflow through a deterministic engine on the host, in an isolated git
worktree. Each template owns its planning stages; there is no standalone
startable Plan template. The browser polls and cancels runs; it never executes,
schedules, or stores run state.

## Current status

This version implements the **Light/Full templates refactor** on top of the
host-owned run pipeline:

- **Host-owned runs** in a durable `software_factory` storage domain (one run
  document per run), with content-addressed artifacts, gate evaluation,
  retries/backoff/caps, repair rounds, cancellation, and crash-safe recovery.
- **Two executable workflow templates.** **Light v4** is Brief → Plan →
  Implement (task graph) → Test → Deliver and **Full v4** is Brief → Requirement
  → Design → Plan → Implement (task graph) → Test → Review → Deliver. Light is
  the default new run. There is no DAG template and no standalone Plan template:
  planning stages are part of the workflows. The old Plan v2 and Light/Full v3
  templates are no longer offered for new runs; existing runs remain readable
  and recoverable.
- **Planning is part of the run.** Light produces `brief.md` and `plan.md`; Full
  additionally produces `requirements.md` and `design.md`. The Plan stage's
  structured result carries the validated Implement task graph and task role
  profiles. The accepted planning artifacts are
  passed to the implementer and (for Full) the reviewer as the specification. You
  may also commit your own plan files (for example under `.factory/plan/`), which
  the implementer and reviewer can read from the worktree.
- **Real workspace execution.** A Light or Full run snapshots the current
  working tree into its base commit; the host initializes a git repository when
  the workspace has none, and uncommitted changes are captured without moving
  the user's branch. Each run gets a retained branch `factory/<runId>` and a
  linked worktree under `.agents/worktrees/<runId>`. The implementer child is the
  only code-writing role; the engine commits the worktree, captures
  `implement.diff`, runs the snapshotted verification commands, produces
  `test-report.md`, and produces `delivery.md`. Planning stages use the no-tools
  planner role. Full adds a read-only reviewer.
- **Bounded repair.** A failed verification or a Full review `needs_revision`
  returns to Implement with bounded evidence; at most two repair rounds are
  allowed, and earlier evidence is superseded so it cannot pass a new commit.
- **Completed runs publish into the workspace.** Completion fast-forwards the
  branch the workspace started on to the run's implementation commit, so the
  delivered folders and Markdown files (`docs/architecture.md`, plans, code,
  verification reports, etc.) appear in the project folder. Publication is a
  safe fast-forward only: the workspace must still be on its starting branch
  with no tracked-file edits, and that branch must still be at the run base
  (or unborn with files matching the snapshot). Otherwise the run branch is
  retained and a diagnostic explains what to merge manually. The branch is
  always kept, the worktree is removed after a completed run, and blocked,
  failed, or cancelled runs keep both. Child tools remain sandboxed to the
  worktree (see the temp-root caveat in Limitations).
- **Workspace project record (`.factory`).** The exporter writes
  `.factory/project.json`, `.factory/runs/<runId>/manifest.json`, and copies of
  the current accepted artifacts (including `implement.diff`) atomically and
  repairs them at startup. `.factory/config.json` and `.factory/plan/` are
  user-owned and are never written by the exporter.
- **Task graph with one plan approval.** The v4 Plan stage decomposes the
  accepted planning artifacts into task nodes, dependencies, write scopes,
  acceptance, check ids, and Implement task role profiles. In **Human** mode the
  run stops at `awaiting_approval`
  before any task or child starts; the Runs view shows a read-only tasks preview,
  Approve/Disapprove, and one model selector per distinct role. Approve binds the
  plan revision, role definitions, and role→model mapping; Request changes
  re-runs the planner with feedback (at most three revisions); Reject/Cancel
  cancels the run. **Auto** approves the plan automatically.
- **Parallel task attempts.** After approval the engine schedules only ready
  tasks (dependencies passed and merged, disjoint write scopes, within the
  per-run concurrency cap). Every task attempt is a fresh child session under
  that task's role preset and approved model, in its own worktree/branch; two
  tasks sharing a role are two separate children. The engine commits each task
  worktree, enforces the write scope and protected gate/CI paths, runs the task's
  selected verification commands, merges accepted task branches into the run
  branch one at a time, and re-runs the combined verification after each merge.
  A conflict or failed combined retest repairs the task with fresh feedback
  (never the previous child); a task at its attempt cap blocks the run. Accepted
  task branches stay separate from the run's completion branch; completion keeps
  the existing safe fast-forward publish. Task attempts record role, selected
  model, duration, attempt/repair counts, and token usage when the host reports
  it. A plan wait, a running task, or an in-progress merge survives host restart;
  running task attempts are interrupted and retried, and passed tasks are not
  rerun.
- **Supported start:** Light or Full v4 with Automatic or Human approval; every
  run uses a new DSH session. Plan, legacy v3, and existing-session starts are
  refused with typed errors.
- **Preserved legacy runs.** Browser-local v1 runs, Plan v2 runs, and Light/Full
  v3 runs remain recoverable; the Runs view shows one notice when the linked
  workspace has any preserved browser-local runs.
- **Verification:** `npm run verify` is green (572 tests, 17 static checks); the
  Light/Full Phase 0 feasibility report is
  `system_planning/spikes/LF-phase0-feasibility.md`. Desktop remains
  **unverified** (no Desktop host in this environment).

## Install

The package is published to npm as `dsh-agentic-software-factory`. Install it
into the Web profile:

```sh
dsh plugin --profile web add dsh-agentic-software-factory
```

Or, in the DSH Web UI, open **Plugins → Add plugin** and enter the package name
(optionally pinned, such as `dsh-agentic-software-factory@0.1.0`).

After installing, reopen the Web UI (or restart the DSH Web process if the tab
does not appear). Remove it with:

```sh
dsh plugin --profile web remove dsh-agentic-software-factory
```

The prebuilt `lib/` output is included in the package, so installing does not
run a build.

### From a local checkout

To load the working copy directly instead, pass its absolute path:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-agentic-software-factory
```

Or open **Plugins → Add plugin** and provide the absolute directory path. A
local directory install links the checkout, so the running code follows the
working copy; a published install is a copy and updates only when a newer
version is installed.

The host half needs all of its DSH services (see [Host integration](#host-integration));
if one is missing the plugin does not activate and the page's run requests fail
visibly rather than falling back to browser-local run execution.

## Using the factory page

### Project link

The factory project is a 1:1 link to one DSH workspace, stored in browser-local
storage behind the `ProjectRepository` port. The DSH workspace registry is the
source of truth for the workspace title and path; the factory stores only the
`workspaceId`. The selector lists workspaces through DSH's own
`workspace.picker` Factory, including its **Add workspace…** directory flow, so
the factory cannot create a factory-only workspace. Selecting a project does not
create or open a session. Unlinking only removes the factory's link; it never
deletes the DSH workspace, its sessions, or files.

### Work Items

- A Work Item is the work to do: `id` (`work-item-<number>`), workspace-local
  `number`, `title`, `description`, and `createdAt`. It is browser-local and
  stored per linked workspace. Its only action is **Run** (or **Run again** once
  it has a run in the linked workspace).
- **New Work Item** requires Title and Description. An optional **Prompt
  template** select defaults to **Free-form**; **Basic** inserts an editable
  Markdown scaffold (`Overview`, `Requirements`, `Constraints`, localized for
  Chinese) into a blank Description and asks before replacing existing text.
  The template id is never stored or sent to the host.
- The Run action is disabled while the linked workspace has a host run for that
  work item in `queued` or `running` state, with a note naming the active run;
  a `blocked` run is not active, so the work item can be run again.
- Work Item numbers are workspace-local and increase monotonically.

The Work Items key `dsh-agentic-software-factory.work-items.<workspaceId>` has a
read-only fallback to the pre-rename `...issues.<workspaceId>` key: legacy
`issue-<number>` records load as `work-item-<number>` and the next save writes
the new key. Malformed stored records are skipped; storage failures leave the
in-memory store working.

### New run dialog

The dialog opens from a Work Item's **Run** action:

- **Prompt** — prefilled from the Work Item description and editable for this
  run; Start requires a non-blank prompt.
- **Workflow template** — Light v4 (5 stages: Brief / Plan / Implement / Test /
  Deliver) is the default; Full v4 (8 stages: Brief / Requirement / Design /
  Plan / Implement / Test / Review / Deliver) is also selectable. There is no
  DAG template option and no standalone Plan option for new runs; previous
  Plan/Light v3/Full v3 runs still display under their legacy names. Each option
  shows its stage count, and the stage path shows the selected template's
  stages.
- **Approval mode** — Auto (agent) is the default for Light and Full; Human is
  selectable and waits at the plan gate before the Implement stage starts.
- **Session** — New session for this run is the default and the only supported
  choice. The dropdown still lists the linked workspace's live DSH sessions, but
  choosing an existing session shows "Runs must use a new session in this
  version." and disables Start.
- The dialog no longer promises a next run number; the run number appears after
  start. Start is disabled for unsupported choices, a blank prompt, or while a
  start is in flight, and a single click burst issues exactly one host start
  command. The dialog closes and switches to Runs on success.
- Start failures keep the dialog open, clear on the next edit, and show the
  typed reason: stale revision ("Refresh and try again"), active-run conflict,
  a workspace-precondition refusal (the workspace could not be snapshotted, an
  invalid `.factory/config.json`, or missing write capability), host
  unavailable, or a generic start failure. The host re-checks the same support
  rules and refuses unsupported combinations independently.
- Closing with the close control, Escape, or the backdrop starts nothing and
  discards the draft. Ctrl/Cmd+Enter starts a supported non-empty run; plain
  Enter does not.

### Runs

Runs are read from the host through the owner-only routes (run list/detail/
start/cancel, plan decision/models, artifact read, agent support, GitHub
availability, and delivery retry). The page:

- polls list + selected detail every 1500 ms **only while a listed run is
  `queued`, `running`, or `awaiting_approval`** (the plan gate remains active so
  a decision made by another client appears); it never schedules or computes a
  next stage and never writes browser run storage;
- shows loading and empty states, and on a failed poll keeps the last good view
  with "Host unavailable — retrying…" (or "Host unavailable. Runs could not be
  refreshed." after an initial load failure) plus a **Retry** action;
- lists runs newest first with run number, work item, template, state, stage
  progress, and age;
- shows a selected run's state pill, blocked label + host message, **Captain
  session** fact, run facts (template, retained branch, base/implementation
  commit, repair rounds, the independent-review outcome, and the snapshotted
  verification commands), pipeline stage steps, a selected-stage inspector
  (position, description, output, attempt count), every attempt with its
  state/failure message/gate outcomes (gate id, artifact/command type, pass/fail,
  reasons), and accepted artifacts with name, shortened SHA-256, byte size, and
  a **Superseded** marker for evidence replaced by a repair round;
- shows template-specific review language: Full shows its review outcome
  (passed / needs revision / failed / pending); Light states that it has no
  independent review by design. The old "not independently reviewed" M1 wording
  is gone;
- offers **Cancel** for `queued`, `running`, `blocked`, and `awaiting_approval`
  runs (it posts the newest known revision and refreshes list + detail once);
  completed, failed, and cancelled runs hide it; while a plan approval is
  pending, the panel's Disapprove → Cancel run records the reason and starts no
  task;
- shows the legacy notice when the linked workspace has preserved browser-local
  v1 runs (see [Persistence and legacy](#persistence-and-legacy)).

### Task graph and plan approval

Both v4 templates add a planner **Plan** stage (after Brief for Light; after
Design for Full). Its structured result carries the task graph and Implement
task role profiles; the host
validates the graph (unique ids, known dependencies, acyclicity, defined roles,
host-supported presets/capability classes, valid selected models, and known
verification command ids) before an approval request can exist. An invalid graph
is a failed plan attempt: the planner retries, and a run that never produces a
valid plan blocks with `plan-invalid` instead of asking for approval. Plans with
roles no task uses have those roles dropped, and a missing/null/string
`writeScope` is normalized before validation. Human approval shows the
**Plan approval** panel in the Runs view:

- a read-only **tasks preview** with task id/title, role, dependencies, write
  scope, checks, acceptance, and dependency edges;
- **Approve** and **Disapprove**; Disapprove requires a reason and offers
  **Request changes** or **Cancel run** (the run is cancelled with the reason);
- one **Agent Role** row per distinct role with a model selector listing only
  the host's supported models, plus expandable read-only role details (name,
  description, preset, capability, instructions).

Changing a role model before approval updates the pending plan hash; Approve
binds the final revision/hash and role→model mapping. Stale decisions, stale
model edits, and a decision for an older revision are refused. After approval a
role or model change needs a new plan revision; there is no per-task model
selector, no inline plan editor, and no persistent role session. Request changes
re-runs the planner with the human message (at most three plan revisions, then
the run blocks with `plan-revision-limit`). Auto mode never shows the panel and
records an automatic approval. The approval request survives a host restart.

The v4 Implement stage stays an agent stage but its graph contract makes the
engine drive task execution: ready tasks run concurrently
within the template's concurrency cap (two by default), each in its own task
worktree under the worktree pool with its own retained branch, and each attempt
starts a fresh child session under the task's role preset and model. Overlapping
write scopes serialize; dependents start only after every dependency is accepted
and merged. A task's changed files are diffed against its base commit and must
all fall inside its approved write scope and outside protected paths
(`.factory/config.json`, CI workflow files). The task's chosen verification
commands run in its worktree before acceptance. Accepted task branches merge
into the run branch one at a time (merge commits allowed), and the combined
verification runs after each merge; a conflict or failed combined retest resets
the integration branch and repairs the task with feedback in a fresh attempt,
bounded by the task attempt cap. The existing safe fast-forward publish is
unchanged. Task records keep role, selected model, attempt/repair counts,
durations, accepted/integration commits, and token usage when the host reports
it.

### GitHub integration

- **Account sign-in.** The topbar **GitHub** button opens the account and
  repository panel. **Sign in with GitHub** uses the OAuth device flow: the host
  requests the code, polls GitHub at the returned interval (honoring
  `slow_down`), validates the token, and stores it only in the host credential
  record. **Use a personal access token instead** validates and stores a PAT the
  same way. Tokens never reach browser state, routes, logs, run records,
  `.factory`, or git config; disconnect deletes the stored record.
- **OAuth App prerequisite.** Device sign-in needs a GitHub OAuth App with
  **Device flow** enabled. Configure its public client id with the plugin config
  `githubClientId` (or the `DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID` environment
  variable). Without one, the device-flow button is hidden and PAT sign-in stays
  available. `gh` remains required only for pull-request delivery.
- **Repositories.** The picker lists accessible repositories with search and
  GitHub pagination, shows visibility and push/read access, and creates personal
  repositories (`private` by default, `auto_init: false`). **Connect** verifies
  the repository through GitHub, sets only the workspace `origin` remote, and
  stores the project link. It asks before initializing a non-git workspace and
  before replacing a conflicting origin; other remotes are never touched.
  **Unlink** forgets the link and leaves git config unchanged.
- **Clone.** **Clone a repository…** clones into a new folder, registers it as a
  new DSH workspace, and links it automatically. The token reaches git only
  through an ephemeral `GIT_ASKPASS` helper removed after the clone. A
  destination that already exists and is not empty is refused; a failed clone
  removes only the folder the operation created.
- The New run dialog offers **Local branch** (default, safe fast-forward publish)
  or **GitHub pull request** delivery. PR mode requires a clean checked-out
  workspace with a detected remote and an authenticated `gh`; it pushes the
  retained `factory/<runId>` branch without force and creates or updates the pull
  request idempotently. Local delivery keeps its existing publish behavior.
- A delivery failure never changes the completed code run: the run records a
  delivery status/message, keeps the retained branch, and the run detail offers
  **Retry delivery**.
- GitHub issue linking has been removed: Work Items no longer carry issue
  references, runs no longer fetch or prompt with issue context, and PR bodies
  no longer add `Closes #N`. Historical records that still contain the optional
  legacy field keep loading and are ignored by the UI, prompts, and delivery.
  There are no reviewers, assignees, teams, or organization controls.

### Workflow roles, models, and run tabs

- New run loads the host agent catalog (`agent-support`) and offers workflow-role
  model selectors (Planner, Reviewer, Implementer). The selected keys are stored
  as the run's `agentModels` and used for stage attempts; task-role models remain
  chosen and validated at the plan gate.
- Run detail is split into **Overview**, **Tasks**, **Roles**, and **Evidence**
  tabs. Tasks show each task's description, limits, write scope, checks,
  dependencies, attempts, failure feedback, and branch/commit/merge evidence;
  Roles show workflow roles and plan task roles with validity reasons; Evidence
  shows accepted artifacts and stage attempts. The plan approval panel is shown
  in Tasks (and is the default tab while a plan request is open).

### Captain session and Open session

While a run executes, the engine creates one dedicated DSH root agent/session
for it with the workspace cwd and the host's default model route. That session
is the run's **Captain (Lead)** session, and its id is stored in the run record
(`session.mainSessionId`). The engine composes it under the
`software-factory-captain` preset (the same no-tools restriction as the stage
planner) and keeps it visibly involved: it sends a kickoff notice with the work
item request, accepted stage results, and a final notice on completion,
blocking, or cancellation. The Captain's replies are coordination notes for the
run's main conversation; the engine remains the scheduler and gate owner, and
the Captain cannot pass a stage or change the schedule. Stage roles run as the
Captain session's children.

The Runs page resolves that session id live: a resolvable session shows its
live DSH title, id, and a click-only **Open session** action (through DSH's
existing `uiWorkspace.openSession`); an unknown or archived session shows
"Session unavailable" with the stored id and no action. The factory never
renames, archives, deletes, or automatically opens a DSH session. On terminal
or blocked runs the engine sends the final Captain notice and keeps the Captain
session live until plugin unload, so the user can still read and continue that
session. When a root is released (plugin unload or recovery cleanup), the host
adapter gives any pending Captain turn a bounded chance to settle first.

This version never executes in an existing session. The Session dropdown lists
live existing sessions only so the refusal is visible; no existing-session
claims are computed.

## Run pipeline

### Workflow contract

`src/factory/workflow/` defines the pure contract surface: frozen workflow
templates, the startable v4 Light and Full templates, the legacy v3 Light/Full
and Plan v2 templates kept for recovery, template validation, start support,
and the `.factory/config.json` model.

- **Light (v4)** — Brief → Plan → Implement (task graph) → Test → Deliver.
  **Full (v4)** — Brief → Requirement → Design → Plan → Implement (task graph)
  → Test → Review → Deliver. The Plan stage declares a plan contract that
  requires a validated task graph; the Implement stage is an agent stage with a
  graph contract (concurrency 2, 3 attempts, 900 s per attempt, protected
  gate/CI paths) that makes the engine schedule task attempts. Every stage
  declares its kind (`agent`, `checks`, or `report`), producer (`agent` or
  `engine`), role (planner, implementer, reviewer, or null for engine stages),
  inputs, outputs, gates, retry/limit policy, and an isolation mode (`workspace`
  for the implementer; `readOnly` otherwise). Brief, Requirement, and Design are
  read-only planner stages that produce `brief.md`, `requirements.md`, and
  `design.md`; the implementer receives the planning artifacts as inputs (and the
  Full reviewer receives them too). Implement declares `implementation.md` and
  captures `implement.diff` (text, 262,144-byte evidence budget; an oversized
  diff is truncated with a notice instead of failing the run); Test and Deliver
  have no DSH role and produce `test-report.md` and `delivery.md`; Review declares a
  structured `pass`/`needs_revision` decision and outputs `review.md`. Test and
  Review carry a repair policy targeting `implement` with at most two repair
  rounds.
- **Legacy templates.** Light/Full v3 (same stage paths as v4 but without the
  Plan stage or task graph) and Plan v2 (Brief → Requirement → Design) are
  preserved for recovery. They are not startable and are not in the startable
  catalog.
- `checkStartSupport` is the single source of truth for supported starts:
  Light or Full + automatic or human approval + new session. Plan, legacy
  templates, and unknown templates return
  `unsupported-template`; other refusals are `unsupported-approval` and
  `unsupported-session`.
- `validateTemplate` rejects invalid templates (duplicate ids, unknown roles,
  unsupported kind/pattern/isolation, non-linear `onPass`, unknown inputs,
  outputs without exactly one required artifact gate, duplicate gate targets,
  missing required gates, invalid command gates, invalid captures/review/repair
  contracts, retry/limit mistakes, invalid completion, and a non-first entry
  stage) and collects every issue.

### Planning stages

Light and Full begin with a planner-owned Brief; Full adds Requirement and
Design. The accepted planning artifacts are run artifacts: the implementer
receives them as inputs, and the Full reviewer receives them as the
specification. You can also discuss and write additional planning files in a
normal DSH session (for example `<workspace>/.factory/plan/plan.md` and
diagrams) and commit them; the implementer and reviewer read those committed
files from the worktree snapshot. The factory does not require a user-authored
plan file because the template's own planning stages produce the specification.

### Worktrees, verification, and repair

- **Start preconditions:** linked local workspace; the host can snapshot the
  working tree into a run base commit (initializing a git repository when
  needed); an optional `.factory/config.json` is valid if present; and a
  write-capable DSH child (spawn provider, permission/sandbox services, and the
  role presets). A failed precondition refuses the start with a typed error and
  creates no run record.
- **Isolation:** the run gets branch `factory/<runId>` at the base commit and a
  worktree at `.agents/worktrees/<runId>` inside the repository (the pool has a
  self-ignoring `.gitignore`, so the main tree stays clean). The implementer
  child, the reviewer, and verification commands run with cwd = the directory
  inside the worktree matching the linked workspace (a repository subdirectory
  is supported); the engine never falls back to editing the main working tree.
  The worktree path, workspace-mapped directory, branch, and base commit are
  stored in the run record for recovery. A start that fails before a record is
  created discards its worktree and unused branch.
- **Verification config:** `.factory/config.json` is user-owned and optional.
  When present it must be valid and declare at least one command; each command is
  `{ id, argv, timeoutMs?, maxOutputBytes? }` and argv is executed without a shell
  in the worktree through the existing bounded command gate. The config is
  resolved from the run's base snapshot: an uncommitted config in a dirty
  workspace is included in that snapshot, while an ignored config is not. When
  no config is present the run has no verification commands and Test records
  that instead of guessing gates. The resolved command contract is snapshotted
  into the run at start, and editing the file mid-run does not change an
  existing run. `skipHooks: true` is an explicit project opt-in to skip git
  hooks for host-driven commits and merges; hooks run by default.
- **Commit and evidence:** after Implement passes, the engine commits the
  worktree onto the run branch and captures `implement.diff` against the base
  commit. Test and Review evidence is tied to the implementation commit. A new
  implementation pass supersedes earlier implementation/test/review artifacts, so
  they cannot satisfy the new commit.
- **Repair:** a Test failure returns to Implement with bounded command evidence;
  a Review `needs_revision` returns to Implement with the bounded review
  findings. Repair rounds are capped (two by default); exceeding the cap blocks
  with `repair-limit`. Per-stage attempt and stage time limits still apply
  (inactivity-based for agent stages).
- **Delivery and cleanup:** Deliver writes `delivery.md` and completes the run.
  Completion fast-forwards the starting branch to the implementation commit
  when that is safe, then removes the worktree (force removal is limited to
  this completed cleanup, so untracked verification output cannot leave the
  worktree behind). The run branch is retained in every case. Blocked, failed,
  or cancelled runs retain both branch and worktree. The engine commits only
  on the recorded run branch and refuses a worktree that was switched away
  from it. Publication never creates a merge commit, never force-pushes, and
  changes nothing when the workspace is dirty or has moved on.

### Engine flow

The engine (`src/factory/execution/engine.ts`) is the only writer of run
records. Pure transitions produce the next revision or a typed
`TransitionError`; the engine persists with the expected revision.

1. **Start.** Validate the request (`checkStartSupport`, non-empty prompt,
   workspace resolution, active-run conflict) before creating anything; create
   the run record `queued` at revision 1. A short global start gate serializes
   starts, allocates the run number from the highest existing number for that
   workspace + work item, and enforces one active (`queued`/`running`) run per
   work item. Run ids are `run-<uuid>`, so they cannot collide with legacy
   browser ids. For v3 templates, start snapshots the workspace base
   (initializing git when needed), runs the preflight above
   (config/capability), creates the worktree, and snapshots the resolved
   verification command gates into the Test stage.
2. **Begin.** A queued run checks capabilities and the workspace, creates its
   Captain/root session (a new DSH session id) under the Captain preset, then
   commits `beginExecution` with the first queued attempt and sends the Captain
   its kickoff notice. For v4 templates, start also requires host plan-role
   support (supported role presets, a model catalog, and a default model). Capability gaps or a missing workspace/root block the
   run with a typed code (`capability-unavailable`, `root-unavailable`) and no
   attempts. The Captain receives coordinated stage notices; its replies never
   gate or schedule the run.
3. **Attempt.** Once `notBefore` is reached, the queued attempt is promoted to
   `running` with a deadline. A plan stage pass validates and submits the plan:
   Human mode records `awaiting_approval` with an open request and queues no
   successor; Auto mode records an automatic approval and queues the Implement
   stage. The Implement stage's graph contract drives a pure ready-set
   scheduler: each ready task gets
   a reserved attempt, its own worktree, a fresh child session (role preset +
   approved model), a write-scope gate, its selected checks, and an integration
   step that merges its branch and re-runs combined verification. For agent stages the limits are inactivity guards:
   `maxAttemptMs` is an idle window whose deadline starts at promotion and is
   reset by child-session activity (activity keeps extending it indefinitely),
   and `maxStageMs` is the stage's idle budget: a retry inherits the stage's idle
   anchor, while a repair or a new stage starts a fresh one; a brand-new run or
   attempt has no activity anchor. The engine builds the prompt (role
   instructions, run/work-item/
   stage/attempt identity, the work-item prompt, accepted input artifacts with
   name/hash/bytes and full content, required outputs and section outlines,
   declared gates, the exact result JSON schema, and prior repair feedback;
   retries additionally get a derived, context-only handoff with the trigger
   and bounded attempt history, the run worktree's branch/base/current HEAD,
   immediate feedback, superseded prior evidence such as review findings and
   implementation notes, and a retry reminder near the end),
   starts one caller-delivery `spawn` stage child under the root (with cwd = the
   run worktree for v3 templates), and awaits its result. The host adapter's
   `watchActivity` reports the child's DSH `session/event`s; the engine persists
   that activity (throttled) and re-arms the timer, so activity keeps extending
   both deadlines indefinitely. Engine-owned stages (`checks` and `report`) never
   spawn a child and keep wall-clock limits; the engine computes and commits
   their outcome itself. Ports without `watchActivity` also keep wall-clock
   limits. Because activity means child-session events, one local tool call that
   emits no session event for longer than `maxAttemptMs` is treated as
   inactivity (tool calls normally emit a start event and a result event).
4. **Result.** A non-`completed` stop reason, a rejected activation, or a
   missing or unparseable JSON result never passes a stage. An inactivity
   deadline still aborts the child and records `execution-timeout` under the
   existing retry/block policy; a result that arrives after the original
   wall-clock deadline but with recent child activity is accepted rather than
   classified as a timeout. The child's final
   assistant message must contain one complete JSON object matching the schema
   (a single surrounding code fence is tolerated; any prose or partial JSON is
   not). A malformed result (wrong run/stage/attempt identity, bad producer
   status, missing/unknown/duplicate outputs, too many bytes, ...) is an
   `invalid-result` failure that opens a repair. A `completed` producer status
   is not completion by itself.
5. **Gates.** For a `completed` producer the engine evaluates **every required
   gate**, never trusting the producer's prose: artifact gates check the
   Markdown content (non-empty, byte maximum, non-whitespace character counts,
   required level-2 sections, fences ignored, headings case-insensitive after
   trimming), and declared command gates are re-run by the engine as explicit
   argv (workspace cwd, timeout, bounded output, caller abort; no shell). Only
   exit code 0 passes; a timeout, signal, or spawn failure fails the gate. Every
   gate result is recorded with evidence (artifact hash/bytes/check results, or
   argv/cwd/exit/signal/timeout/truncated output excerpt).
6. **Artifacts.** If every gate passes, each output is hashed (SHA-256 of the
   UTF-8 bytes), stored in the content-addressed attachment store, and verified
   (stored hash and byte count must match). Only then does `recordAttemptPass`
   commit the pass transition; the artifact refs are written after the blobs
   exist. The next stage's inputs resolve from these accepted artifacts. The
   accepted final Design artifact completes the run; nothing else can.
7. **Failure policy.** `invalid-result`, `gate-failed`, and `producer-failed`
   queue a repair immediately with feedback; `execution-failed`,
   `execution-timeout`, and `interrupted` retry after the declared backoff;
   `producer-needs-input` and `producer-blocked` block the run immediately with
   the producer's reason. Reaching the attempt cap blocks with `attempt-limit`;
   the stage inactivity budget (no child-session activity for `maxStageMs`)
   blocks with `stage-time-limit`. Feedback is bounded to
   8,000 characters. For v3 checks stages, a gate failure routes to the declared
   repair target and supersedes current evidence; exhausting the repair cap
   blocks with `repair-limit`. A Full review `needs_revision` decision follows
   the same repair path.
8. **Cancel.** Cancel requires the expected revision and is accepted for
   `queued`, `running`, or `blocked` runs. A live activation is aborted and
   disposed; terminal runs return unchanged. A late result after cancellation is
   stale and writes nothing.
9. **Duplicate and stale results.** Only the active, running attempt can be
   accepted, and only once. A result for an already-settled or superseded
   attempt is a no-op (`duplicate`); a result for an interrupted or cancelled
   attempt or an unknown/never-started attempt is `stale`. Neither writes.
10. **Journal.** Every committed transition appends contiguous,
    sequence-numbered events (`run.created`, `run.started`, `attempt.*`,
    `attempt.needs_revision`, `gate.evaluated`, `artifact.accepted`,
    `run.blocked`, `run.completed`, `run.cancelled`, `run.recovered`) carrying
    the ids they concern. Attempts carry per-run monotonic fencing tokens;
    recovery takes a new lease epoch.

### Recovery

Plugin activation starts recovery without blocking the host. The engine loads
all run records and, for every non-terminal `queued`/`running` run:

- A persisted root session is resumed by its **same** id with the host default
  route. The adapter first checks the registry's archived sessions; an archived,
  missing, or unresumable root blocks the run with `root-unavailable` and never
  creates a replacement root.
- The run takes a new lease `{ owner, epoch: previous + 1 }` and appends
  `run.recovered` with the interrupted attempt id (or null for a queued run that
  never began). When the root cannot be resumed, the block is committed with
  `run.blocked` and no `run.recovered`.
- A persisted `running` attempt is marked `failed` with `interrupted` and
  follows the normal retry policy; a persisted `queued` attempt is scheduled
  normally; a passed stage is never rerun.
- A v3 run reattaches its recorded worktree from its retained branch before the
  next attempt; a completed run's leftover worktree is removed during recovery
  while its branch stays.
- Runs in `blocked`, `completed`, `cancelled`, or `failed` are not resumed. An
  old activation is never treated as live; its result is stale.
- Plugin dispose aborts activations and releases roots without writing terminal
  state, so the next activation recovers the same interruption.

The accepted storage-json per-record limitation applies to recovery as well:
malformed or unaccepted-version run documents are read as absent (see
[Persistence and legacy](#persistence-and-legacy)).

### Read model

The host returns `RunSummaryView` / `RunDetailView` / `StageView` projections
(no journal events in the public view; the record keeps them as evidence):

- Summary: id, number, work item, template id/version, state, active stage,
  createdAt/finishedAt, revision, blocked code/message, stage count, passed
  stage count, retained branch, base/implementation commit, repair rounds,
  `reviewRequired`, and `reviewOutcome` (`pass` / `needs_revision` / `failed` /
  `pending`, or null).
- Detail adds the prompt, the session (`mode: 'new'`, Captain session id or null),
  stages (with kind), attempts, artifact refs (including commit binding and
  supersession), the snapshotted verification commands, the current plan
  revision (graph, role models, hash, approval state, decisions), task records,
  task attempts (role, model, duration, token usage), and host plan-role support
  (role presets, model catalog, default model).
- Stage views map the record to `queued` / `running` / `passed` / `failed` /
  `blocked` / `cancelled`; a cancelled run shows non-passed stages as
  `cancelled`, a blocked run shows non-passed stages as `blocked`, and a passed
  stage stays `passed`.
- Run states: `queued`, `running`, `awaiting_approval`, `awaiting_decision`,
  `blocked`, `completed`, `failed`, `cancelled`. `queued`, `running`, and
  `awaiting_approval` are active (a waiting plan gate blocks a second run for the
  same work item and is polled); `completed`, `failed`, and `cancelled` are
  terminal. `awaiting_decision` remains vocabulary only.

## Host integration

`src/index.ts` is the host entry: it declares the plugin name, injects the DSH
services the host needs, and applies the host plugin. The injected services are
`webServer`, `workspaceRegistry`, `agents`, `subagents`, `agentPresets`,
`attachments`, `storageDomain`, `credentials`, `sessions`, `subprocess`,
`agentDefaultModel`, and `llm` (`sessions` supplies the stage child `session/event`
feed for activity-aware deadlines; `credentials` owns the GitHub credential
record); the plugin stays inactive while any is missing, so host requests fail
visibly instead of a browser fallback. `src/host/README.md` documents the
services, storage schema, routes, adapters, and recovery in detail.

- **Planner and Captain presets.** Activation registers
  `software-factory-planner` (legacy Plan recovery) and
  `software-factory-captain` with the installed package export
  `dsh-agentic-software-factory/planner-role` (never a file URL). The role plugin
  applies `tools.restrict({ allow: [] })`, so the Captain and any legacy stage
  child have no file, shell, network, or delegation tools. Stages return their
  result as JSON in their final assistant message. The restriction is enforced
  by composition, not prompt text. Presets are registered before anything else
  and removed on teardown.
- **Implementer and reviewer presets.** Activation also registers
  `software-factory-implementer` and `software-factory-reviewer`. Each mounts
  its own DSH tool packages (`dsh-tool-fs`, `dsh-tool-fs-search` with the
  required `sampleOverCapGlobResults: false`, and `dsh-tool-bash` for the
  implementer only) plus the installed
  `dsh-agentic-software-factory/role-boundary` export. That plugin applies the
  tool allow-list at agent scope from `agent/created` before the child's first
  turn: implementer keeps bash/read/write/edit/apply_patch/glob/grep/read_image;
  reviewer keeps only read/glob/grep/read_image. No delegation or web tools. The
  run root is pinned to `workspace-write` through the host permission service and
  checked with the sandbox policy before stages run; a missing permission or
  sandbox service makes Light/Full starts refuse with a typed capability error,
  never fall back to the main tree.
- **Storage.** The `software_factory` storage domain, version 2, layout
  `per-record`, with the `runs` and `github_connections` tables; version 1
  remains readable because the runs schema is unchanged. Each run is one
  document keyed `<workspaceId>_<runId>`; the adapter validates every write with
  the zod run schema before any table call, creates with an absence check, and
  updates with one revision CAS. A connection link is one document keyed by
  workspace id and stores no token, account login, or filesystem path. The
  default DSH storage route (`storage-json`, root `$DSH_HOME/storages`) serves
  both.
- **Workspace project record.** Activation reads the plugin version once from
  the package's exported `./package.json`, builds a host exporter over the
  shared artifacts/workspaces adapters and a Node filesystem port, schedules an
  export after eligible committed run-record updates, and kicks off a
  non-blocking startup reconcile. Export failures are diagnostics only. The
  startup backfill and in-flight exports are included in `whenIdle()`; teardown
  stops scheduling new exports without waiting for filesystem work.
- **Routes.** One owner-only prefix route at `/software-factory` with
  `auth: 'required'`. The route layer admits only `peer.principal.kind ===
  'owner'` (403 otherwise), validates JSON bodies (32 KiB UTF-8 limit, strict
  fields, malformed JSON → `invalid-json`), maps typed app errors to
  `{ error: { code, message, field? } }`, sets `Cache-Control: no-store` on
  every response, and never reads or writes run storage itself.
- **Adapters.** The DSH-backed ports create/resume/release root agents (always
  passing the host default route, checking archived sessions before resume),
  start caller-delivery `spawn` stage children under the role preset with
  maxDepth 1, the run worktree as cwd, and abort signal (no per-run model
  override, no transcript inspection), watch each stage child's `session/event`
  feed for activity-aware deadlines, store/read artifacts through
  content-addressed attachments, run declared argv through `subprocess.spawn`
  (no shell, bounded tails, grace period, abort/timeout classification), resolve
  workspaces, read `.factory/config.json`, drive direct git worktree
  create/commit/diff/reattach/remove, and provide system clock, UUID ids, and
  SHA-256.
- **Lifecycle.** Registration order is preset → storage domain → engine and
  service → recovery kickoff → routes. One `ctx.effect` disposer tears down in
  reverse order (routes, engine with timers/activations/root handles, domain,
  preset). Preset, domain, or route registration failure is fatal and rolls
  back; a recovery load failure is only logged.
- **Sessions.** Run roots are real DSH sessions (plain UUID ids) owned through
  `ctx.agents`; stage children are subagent activations under the root. The
  implementer has write/shell tools scoped to its worktree; the reviewer is
  read-only; the Captain and legacy planner have no tools.

## Persistence and legacy

### Host-owned runs

- Run records live in the host storage domain `software_factory` (version 2,
  `per-record`, table `runs`), not in the browser. With the default
  `storage-json` backend they are documents at
  `$DSH_HOME/storages/software_factory/runs/<workspaceId>_<runId>.json`, each
  `{ "version": 2, "record": { ... } }`; run ids and workspace ids keep keys
  path-safe (`/^[a-zA-Z0-9_-]+$/`).
- A run document is **refs-only for artifacts**: the record holds the prompt,
  template snapshot, attempts, gate evidence, result summaries, journal, and
  artifact refs (`id`, `name`, `sha256`, `bytes`, `attachmentId`, stage/attempt
  ids), never artifact bodies. Artifact bodies live in DSH's content-addressed
  attachment store; retention/GC is outside M1.
- Write-time validation: every create/update zod-parses the complete record
  before touching the table. `create` is create-only (absent check + put) and
  `update` is one CAS `table.update` on the stored revision. `loadAll` parses
  every present record rather than skipping one.
- **Accepted M1 limitation (`storage-json` `per-record`).** The backend reads
  malformed JSON and documents stamped with an unaccepted version as **absent**
  records: the domain opens successfully, the run is missing from host state,
  and the file stays on disk untouched. There is no separate integrity layer and
  the condition is not surfaced as an error. Well-formed documents that fail the
  run schema still reject at open (`invalid-record`, the rejecting default).
  This limitation is recorded in the S2 and T2.8 records.
- The engine is the only writer; the browser writes no run storage. A CAS
  mismatch makes the engine re-read and re-evaluate the transition; a stale
  cancel is rejected before any write.

### Workspace project record (`.factory`)

DSH storage is the authoritative run history. Beside it, the host maintains a
derived, reviewable project record in the selected **local** workspace:

```text
<workspace>/.factory/
  project.json           # identity, maintained by the exporter
  config.json            # user-owned verification commands (never written here)
  plan/                  # user-owned planning files (never written here)
  runs/
    run-<uuid>/
      manifest.json
      artifacts/
        brief.md          # Light and Full
        requirements.md   # Full
        design.md         # Full
        implementation.md
        implement.diff
        test-report.md
        review.md         # Full only
        delivery.md
```

- `project.json` is the only non-rebuildable data: `schemaVersion`, a generated
  `factoryProjectId` (`prj_<uuid>`), `plugin`
  (`dsh-agentic-software-factory`), `pluginVersion`, and `createdAt`. It is
  created exclusively once per workspace; later runs and exports adopt the
  existing id. A malformed or foreign `project.json` is never overwritten and
  the export aborts with a logged diagnostic. Deleting the file starts a new
  project id (accepted; the DSH run history is unaffected). Copying a repository
  duplicates the id; there is no fork detection in this slice.
- `manifest.json` is a deterministic snapshot of one run: run identity
  (`id`, `workspaceId`, `workItemId`, template/approval, `state`, `revision`,
  timestamps), declared stage order, gate outcomes only (no reasons/evidence),
  and accepted artifacts in acceptance order with `id`, `name`, `format`,
  `stageId`, `attemptId`, `sha256`, `bytes`, `path`, and `acceptedAt`. v3 runs
  additionally record `templateVersion: 3`, `branch`, `baseCommit`, `headCommit`,
  `repairRounds`, `reviewRequired`, `reviewOutcome`, and the `verification`
  command snapshot; artifacts gain `format: 'text'` for the diff and `commitId`
  for commit-bound evidence. v2 Plan manifests omit the new fields so a rebuild
  stays byte-identical. The manifest never contains prompts, transcripts, tool
  logs, attempt results, session ids, gate evidence, attachment ids, worktree
  paths, or host paths.
- Artifact bodies are copies of the DSH attachment store's bytes, verified
  against the run record's SHA-256 and byte count. Only **current accepted**
  artifacts are exported (superseded artifacts from an earlier repair round are
  not); Markdown and the captured text diff are exported. The exporter never
  reads, writes, or requires `.factory/config.json` or `.factory/plan/`.
- **When:** after a committed run-record update when the accepted artifact set
  grew, or when the run reached a stopped state (`blocked`, `completed`,
  `failed`, `cancelled`); plus a startup backfill/repair that exports every
  stopped run and every live run with accepted artifacts. Export is best-effort:
  failures are logged as diagnostics and never reject the run commit or change
  run state.
- **How:** writes are serialized per workspace, use a temp file in the
  destination directory then rename, skip files whose bytes are identical, and
  write `manifest.json` last. Missing, corrupt, or stale artifact copies are
  rewritten from DSH without rerunning the run.
- **Local workspaces only.** The writer resolves the workspace directory live
  through `workspaceRegistry` (never the record's `workspacePath`), then uses
  Node `fs` through a small filesystem port. These writes do not follow DSH
  tool/sandbox policy and do not reach remote/SSH workspace environments.
- **Commit or ignore?** The plugin never edits `.gitignore`. Runs snapshot the
  working tree, so uncommitted changes become part of the run base; commit the
  whole `.factory/` record or ignore the derived `.factory/runs/` between runs
  to keep it out of later snapshots. The run's planning stages produce accepted
  planning artifacts, so no committed plan file is required; if you add
  user-authored planning files (`.factory/plan/`) that the implementer or
  reviewer should read from the worktree, commit them, as you must commit
  `.factory/config.json`. The worktree pool `.agents/worktrees/` carries its own
  self-ignoring `.gitignore` and stays untracked. `project.json` is the only piece
  that cannot be rebuilt.
- **Out of scope:** Work Items and the browser project link remain
  browser-local; there is no Work Item export, no UI export status, no
  retention/GC, and no automatic `.gitignore` edit.

### Browser-local data

- The project link (`dsh-agentic-software-factory.project`) and Work Items
  (`dsh-agentic-software-factory.work-items.<workspaceId>`) remain
  browser-local, per workspace, behind repository ports. They are not shared
  across browsers or profiles.
- Work Items read the legacy `dsh-agentic-software-factory.issues.<workspaceId>`
  key only when the work-item key is absent; `issue-<number>` records load as
  `work-item-<number>` and the next save writes the new key.
- **Preserved v1 runs.** Earlier browser-local runs live under
  `dsh-agentic-software-factory.runs.<workspaceId>`. The v1 run domain and
  browser repository remain in the tree (`src/factory/run/`,
  `src/ui/run/browserRunRepository.ts`) for the preserved records and their
  tests, but the live page no longer composes them and never imports, migrates,
  executes, lists, writes, or removes them. The Runs view only reads a count and
  shows one notice: "Earlier browser-local runs are preserved in this browser
  but are not shown or executed." Legacy `run-work-item-<itemNumber>-<runNumber>`
  ids therefore never collide with host `run-<uuid>` ids.

## Verification status

Records: `system_planning/spikes/S1a-run-root.md`, `S1b-role-boundary.md`,
`S2-storage.md`, `S3-artifacts.md`, `S4-routes.md`,
`system_planning/spikes/DSH-0.4-migration.md` (the 0.4 migration and smoke),
`system_planning/spikes/M1-host-verification.md` (T2.8/T4.3 and the 0.4
smoke), and
`system_planning/verification/T3.5-ui-verify.md`.

| Check | Result |
| --- | --- |
| S1a — owned root create/resume, typed structured result, missing/archived detection (DSH 0.3.0-rc.5) | PASS on 0.3; the 0.4 result seam is covered by the migration record and 0.4 smoke |
| S1b — read-only role boundary through the preset and `tools.restrict` (DSH 0.3.0-rc.5) | PASS on 0.3 (only `structured_output` visible); under 0.4 the preset leaves no tools and real Plan runs completed under it |
| S2 — durable per-record storage, serialized updates, revision CAS, restart | PASS, with the accepted malformed/foreign-version limitation above |
| S3 — content-addressed artifacts, byte-exact reads, restart/durability | PASS (objects live outside session logs; no automatic GC; 8 MiB accepted in the probe) |
| S4 — owner-only route from the real Web client | PASS for Web (cookie 200, no-cookie 401, non-owner 403); **Desktop unverified** |
| DSH 0.4.0-rc.1 migration + real-host smoke on the packed tarball | PASS — 394 tests at the time, 16 static checks, 18/18 smoke checks (see below) |
| `.factory` project-record slice | PASS — pure model, exporter, plugin backfill/wiring, and real-engine Plan export tests; packed-bundle runtime version lookup verified; 425 tests, 16 static checks |
| Light/Full Phase 0 feasibility (DSH 0.4.0-rc.1) | PASS — role boundary (`tools.restrict` at agent scope via `agent/created`), permission/presence, no interactive approval, direct-git worktree create/commit/diff/reattach/remove, command-gate execution in the worktree, read-only reviewer returning strict JSON; see [LF-phase0-feasibility.md](system_planning/spikes/LF-phase0-feasibility.md) |
  | Light/Full refactor tests | PASS — v3 Light/Full contracts and validation, engine checks/report stages, commit/diff capture, review decisions, repair/supersession/repair-limit and stale-evidence transitions, start preconditions and typed refusals, real-git worktree adapter, verification-config parser/adapter, role-boundary plugin, v3 exporter, and v3 route composition; 496 tests |
| Light/Full real-host smoke on the final build (DSH 0.4.0-rc.1) | PASS — packed tarball install into a disposable Web profile; host activation and four presets; Light success, Light verification failure → repair, Full `needs_revision` → repair → re-review → deliver; SIGKILL/restart recovery; cancel; old Plan v2 recovery on an upgraded profile; UI template/default/review/branch display; exact implementer/reviewer tool boundaries; see [LF-real-host-smoke.md](system_planning/verification/LF-real-host-smoke.md) |
| T2.8 — real-host smoke on DSH 0.3.0-rc.5 | PASS (historical; see below) |
| T3.5 — UI verification on DSH 0.3.0-rc.5 | PASS (historical; see below) |
  | `npm run verify` | typecheck + lint + build + 17 static checks + 496 tests, all green |

**DSH 0.4.0-rc.1 migration and smoke (current runtime).** DSH 0.4 removed the
subagent `outputSchema`/`SubagentResult.structured` API and `Workspace.path`.
The host adapter now reads one strict JSON object from the child's final
assistant output (a single surrounding code fence is tolerated), and the engine
revalidates it with the unchanged result-draft and gate checks. Workspace
directories come from
`workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`;
new run roots are attached to their workspace with `attachSession`. The
packed-bundle smoke on DSH 0.4.0-rc.1 passed all 18 checks: real Web UI Start
click → one POST → completed Plan run; SIGKILL/restart recovery without
rerunning Brief; artifact reads with matching SHA-256/bytes; typed refusals;
installed `planner-role` export resolution; and the storage-json per-record
limit. The Runs view still showed `Root session: Session unavailable <id>` for
the programmatic roots; real Open-session remains VM-covered. Desktop is
unverified. See [DSH-0.4-migration.md](system_planning/spikes/DSH-0.4-migration.md)
and the 0.4 section of [M1-host-verification.md](system_planning/spikes/M1-host-verification.md).

**`.factory` project-record slice.** `npm run verify` is green at 425 tests and
16 static checks. New suites cover the pure model
(`tests/factory-project-record.test.mjs`), the temp-workspace exporter,
identity claim/adoption, atomic no-op/revision writes, stale repair,
malformed-identity refusal, containment, and diagnostics
(`tests/host-project-export.test.mjs`), startup backfill/`whenIdle` and
version lookup (`tests/host-plugin.test.mjs`), and the real-engine Plan run
exported to `.factory` (`tests/host-composition.test.mjs`). The packed tarball
was extracted in a temporary directory (not installed into a profile) and its
`package.json` version changed; the built host bundle logged the changed
version at activation, confirming the runtime `./package.json` lookup.

**Light/Full templates refactor.** `npm run verify` is green at 496 tests and 17
static checks. New suites cover the v3 contracts and start refusals
(`tests/factory-workflow.test.mjs`), the engine flows for Light and Full
including verification failure and review `needs_revision` repair, repair cap,
commit-bound evidence and preflight refusals (`tests/factory-v3-flow.test.mjs`),
the pure repair/supersession transitions
(`tests/factory-v3-transitions.test.mjs`), the real-git worktree adapter
(`tests/host-worktree.test.mjs`), verification-config parsing and the host
adapter (`tests/factory-verification.test.mjs`), the role-boundary plugin
(`tests/host-role-boundary.test.mjs`), and v3 `.factory` export/composition
(`tests/host-project-export.test.mjs`, `tests/host-composition.test.mjs`). The
Phase 0 spike records the DSH 0.4.0-rc.1 probe evidence
([LF-phase0-feasibility.md](system_planning/spikes/LF-phase0-feasibility.md)).
The final packed build was smoke-tested against a real disposable DSH 0.4.0-rc.1
host: Light success and verification-failure repair, Full review
`needs_revision` → repair → re-review, SIGKILL/restart recovery, cancel, old Plan
v2 recovery on an upgraded profile, UI template/review/branch display, and the
implementer/reviewer tool boundaries all passed. The report and evidence are in
[LF-real-host-smoke.md](system_planning/verification/LF-real-host-smoke.md). An
earlier smoke of a pre-fix build caught an inject bug (direct property access to
optional `permissionPresets`/`sandboxPolicy` services threw in Cordis); it was
fixed with `ctx.get(...)` and retested successfully.

**T2.8 real-host smoke on DSH 0.3.0-rc.5 (historical; Web path verified).** In a throwaway DSH home and
profile with the packed tarball installed (not linked from the repository), a
real Plan run was started by clicking **Start run** in the actual Software
Factory page: the page issued exactly one `POST /software-factory/workspaces/
<id>/runs`, the dialog closed, the view switched to Runs, and the run completed
Brief → Requirement → Design with three accepted artifacts, gate outcomes, and
the "not independently reviewed" note. A second run was killed with SIGKILL
while its Requirement attempt was running and, after a host restart, resumed the
same root, marked that attempt `interrupted`, retried it, and completed without
rerunning the passed Brief stage. The smoke also observed: typed 422 refusals
for Full/Light/Human/existing-session (and inline UI refusal with Start
disabled); unknown-field 400; artifact reads with matching SHA-256/bytes,
`text/markdown; charset=utf-8`, and `no-store`; the installed
`dsh-agentic-software-factory/planner-role` export resolved through the live
preset registry (no file URL); and the storage limitation (malformed and
version-2 run documents read as absent, files untouched).

T2.8 limits, recorded as such:

- **Desktop is unverified** — no Desktop host exists in this environment.
- The real Runs view showed `Root session: Session unavailable <id>` for the
  programmatically created roots because the seeded workspace's session account
  did not surface them. The root exists, resumes, and is released correctly;
  live-title and **Open session** from a real Runs view were not verified there
  (VM fixtures cover that path).
- Two browser console errors and host stderr lines came from the copied account
  credential/environment, not from this plugin.

**T3.5 UI verification on DSH 0.3.0-rc.5 (historical).** The built client bundle was loaded through the real
module-loader envelope in a VM harness: entry/slot integrity with zero console
output; loading and empty states; host-unavailable keeps the last view and
retries on the next poll; Start and Cancel each issue one host command and one
list+detail refresh with zero run-storage writes; the legacy notice is
read-only; the built client works against the real owner-only route layer, app
service, projection, and cancel transition over a fake engine. The real Web page
was checked in a disposable host for empty, loading, active, completed, blocked,
cancelled, host-unavailable, and legacy-notice states. T3.5 did not click Start
on the real page (T2.8 did); active/loading/unavailable used CDP fixtures and
deliberate failures.

**Not verified / limits carried forward:** Desktop; live-title/Open-session for
a real programmatic root in a real Runs view (both on 0.3 and 0.4); the prompted
Captain session's real-host smoke (this revision is covered by the engine and
host-adapter tests, not yet by a recorded real-host run); the accepted
storage-json limitation; the `.factory` record's local-workspace-only
limitation (not verified against a real host in this slice); the functional
scope below.

## Out of scope

This refactor deliberately excludes: project-level planning documents outside
run artifacts, a third template, parallel implementation beyond the task graph,
general automatic merging beyond the safe fast-forward publish, pull
requests, existing-session runs, human approval beyond the single plan gate,
durable Captain decision requests, parallel patterns, Agent Teams, SSE push, an
artifact content viewer beyond the referenced route, an event browser, per-task
model selection, Work Item export, and migration of legacy browser runs. The engine assumes one host
process owns a run; the record's revision, lease, fencing token, and CAS keep
the door open for a later multi-process lease without changing the format. The
run's main session is an actively prompted Captain that receives coordination
notices and replies, but the Captain has no decision or gating authority. The
legacy Plan and Light/Full v3 templates are kept only so old runs remain
recoverable; startable Light and Full v4 runs use the planner, implementer, and
reviewer presets.

Accepted artifacts are exported to the workspace as the derived `.factory`
record above; that record does not replace DSH history.

## Features

- Native sidebar tab (**Software Factory**) registered through the
  `sidebar.panellist` and `main` slots — not a separate app.
- Project selector using DSH's own `workspace.picker` Factory, including
  **Add workspace…**, in the factory's top navigation bar beside the brand and
  the Work Items / Runs navigation.
- **Work Items** view: browser-local list and detail, New Work Item modal with
  an optional prompt-template authoring aid, Run / Run again, active-run
  disablement from host run summaries, and legacy Issues migration.
- **New run** dialog: Light default, Full selectable, inline reasons and
  disabled Start for unsupported approval/session choices, async start with
  typed failures, single-flight start, no promised next run number, and
  preserved keyboard / submit / close behavior.
- **Runs** view: host list + detail, 1.5 s polling only while active,
  loading/empty states, host-unavailable banner + Retry, state and blocked
  labels, Captain-session fact with click-only Open session, run facts (branch,
  commits, repair rounds, review outcome, verification commands), stage steps
  and inspector, attempts, gate outcomes, accepted artifacts (including the
  diff) with SHA-256/bytes and supersession markers, template-specific review
  language, cancel for queued/running/blocked, and the read-only legacy notice.
- Host run engine with durable per-record storage, content-addressed artifacts
  (Markdown and captured diff), artifact and command gates,
  retries/backoff/attempt cap/activity-aware stage deadlines, repair rounds,
  typed blocks, cancellation, fencing tokens, journal, and recovery.
- **Light/Full execution:** preflighted starts, isolated git worktrees and
  retained branches, template-owned planning stages, engine-owned verification
  and delivery, independent Full review, commit-bound evidence, bounded repair,
  safe fast-forward publication of a completed run into the workspace, and
  worktree cleanup on completion. Dirty or moved workspaces are left alone.
- Derived workspace project record under `.factory/`: project identity, a
  deterministic run manifest (branch/commit/review/verification metadata for
  v3), and copies of current accepted artifacts, written atomically and repaired
  at startup without touching user-owned config or planning files.
- Owner-only host routes and a self-contained host ESM bundle with zod inlined;
  the client bundle contains no zod or host code.
- Light and dark appearance follow DSH's appearance tokens. The UI maps its
  palette and status colours onto `--dsw-alias-*` tokens and has no theme
  toggle of its own.
- Locale registration (`en`, `zh`) for all UI copy; the locale resources carry
  the plugin title and description and point at `docs/DETAIL.md`.
- Standalone SVG icon (`icon.svg`); prebuilt `lib/` shipped in the package.

## Package layout

```
dsh-agentic-software-factory/
├── package.json          # DSH bundle manifest, exports, files, scripts, zod dependency
├── cordis.patch.yml      # inserts the plugin row into the profile
├── icon.svg              # package icon
├── tsconfig.json         # typecheck configuration (no emit)
├── tsconfig.build.json   # declaration-only emit configuration
├── tsdown.config.ts      # host + role-boundary + planner-role + client bundle build
├── .oxlintrc.json        # Oxlint + vendored anti-slop rules
├── src/
│   ├── index.ts          # host entry: name, inject, apply
│   ├── client.ts         # client entry: locale, slots, project/work-item/host-run composition
│   ├── factory/          # framework-free core (pure; no React/DOM/DSH/Node imports)
│   │   ├── README.md     # domain/contract layout and dependency rules
│   │   ├── workflow/     # template contracts, Light/Full v4, legacy v3/Plan v2, catalog, validation, start support, verification model
│   │   ├── verification/ # `.factory/config.json` parser/resolver
│   │   ├── artifacts/    # Markdown checks, result schema builder/draft validation, identity
│   │   ├── execution/    # records, transitions, prompt, projection, ports, engine
│   │   ├── project-record/ # pure `.factory` project/manifest model, paths, eligibility
│   │   ├── app/          # FactoryService and typed app errors over the engine
│   │   ├── project/      # factory project <-> DSH workspace link
│   │   ├── work-item/    # Work Item model/store (browser-local)
│   │   └── run/          # preserved legacy browser-local v1 run domain (not composed by the page)
│   ├── host/             # DSH-bound adapters and plugin lifecycle
│   │   ├── README.md     # services, storage, routes, adapters, recovery
│   │   ├── plugin.ts     # activation/teardown, preset, domain, engine, routes
│   │   ├── routes.ts     # owner-only prefix route + pure handleRequest seam
│   │   ├── domain.ts     # software_factory domain spec + zod run schema
│   │   ├── records.ts    # write-validated, CAS run-record adapter
│   │   ├── project-export.ts # best-effort `.factory` exporter over a filesystem port
│   │   ├── plugin-version.ts # reads the plugin version from the package export
│   │   ├── agents.ts     # DSH root/child agent adapter
│   │   ├── artifacts.ts  # content-addressed attachment adapter
│   │   ├── worktree.ts   # direct-git worktree/branch/commit/diff adapter
│   │   ├── project-config.ts # reads `.factory/config.json`
│   │   ├── role-boundary.ts  # agent-scope tool allow-list preset plugin
│   │   ├── commands.ts   # declared-argv command gate runner
│   │   ├── workspaces.ts # workspace registry adapter
│   │   ├── clock.ts, ids.ts, hash.ts  # system clock, UUID ids, SHA-256
│   │   └── planner-role.ts  # preset-scoped no-tools role plugin
│   └── ui/               # presentation, one folder per domain
│       ├── contracts.ts  # structural subset of the host props we consume
│       ├── locale.ts     # UI keys and en/zh messages
│       ├── project/      # selector, workspace link, browser project storage
│       ├── work-item/    # Work Items view, New Work Item modal, prompt templates, browser storage
│       ├── run/          # Runs view, New run modal, host run client + polling hook,
│       │                 # run state helpers, session catalog, legacy run count,
│       │                 # preserved v1 browser run repository/hook (not composed)
│       ├── workspace/    # composes the work-item store + host run client per workspace
│       ├── shell/        # FactoryShell and its styles
│       └── shared/       # icons, browser storage access, legacy records
├── lib/                  # prebuilt output shipped in the package
│   ├── index.js          # host entry (ESM, zod inlined)
│   ├── planner-role.js   # preset-scoped no-tools role plugin (ESM)
│   ├── role-boundary.js  # preset-scoped agent tool-boundary plugin (ESM)
│   ├── client.js         # classic browser script wrapped for the loader
│   └── types/            # generated .d.ts declarations
├── locale/
│   ├── en.json
│   └── zh.json
├── docs/
│   ├── DETAIL.md
│   └── DETAIL.zh.md
├── scripts/
│   ├── build.mjs         # build orchestration
│   └── check.mjs         # static validation
├── tests/                # node --test suites (see below)
├── system_planning/      # implementation plan, research, spikes, verification records
├── tools/
│   └── oxlint/anti-slop/ # vendored anti-slop Oxlint rules + provenance
├── README.md
└── .gitignore
```

Test suites under `tests/` include the core contracts (`factory-workflow`,
`factory-artifacts`, `factory-transitions`, `factory-projection`,
`factory-engine`, `factory-recovery`, `factory-app`, `factory-project-record`,
`factory-verification`), the v3 execution suites (`factory-v3-flow`,
`factory-v3-transitions`), the host layer (`host-domain`, `host-agents`,
`host-adapters`, `host-worktree`, `host-role-boundary`,
`host-project-export`, `host-plugin`, `host-routes`, `host-composition`,
`package`), the UI (`ui-host-runs`, `ui-run-state`,
`ui-run-start`, `ui-legacy-runs`, `ui-helpers`, `workspace-stores`,
`session-catalog`, `client`), and the preserved legacy/import domains
(`factory-run`, `factory-project`, `factory-work-item`). All core tests use
in-memory fakes and real Node hashing; they require no DSH process or model
call. `host-worktree` runs real git in temporary repositories.

## How it works

`package.json` declares `dsh.bundle.patch` (`cordis.patch.yml`) and
`dsh.client` (`platform: "web"`, `immediately: true`). The injected client
packages are the locale, layout, sidebar, and workspace client modules; the
workspace entry orders the factory after the owner of the workspace picker.

The TypeScript sources are built with `tsdown` into `lib/index.js` (host, ESM),
`lib/planner-role.js` (preset-scoped plugin, ESM), and `lib/client.js` (client,
wrapped in the `window.__ModuleLoader__.load` envelope as a classic script).
`tsc` emits the declarations under `lib/types/`. The host bundles inline zod
and import only Node builtins or relative chunks; the client bundle reads React
from DSH's module table and contains no zod or host code. The built client
bundle registers:

1. a `zh`/`en` dictionary under namespace `dsh-agentic-software-factory`
   where `title` is `Software Factory` and every visible UI string is looked up;
2. the `main` slot panel with key `software-factory`, rendering the factory
   page; and
3. the `sidebar.panellist` icon with the same id, so clicking the tab selects
   that panel.

**Host half.** `src/index.ts` declares the ten injected services and calls
`applyHostPlugin` from `src/host/plugin.ts`: register the planner preset, open
the `software_factory` domain, build the DSH ports, create the engine and app
service, kick off recovery, and register the routes. One effect disposer tears
everything down in reverse order. All DSH imports in `src/host/` are type-only;
DSH runtime services come from `ctx`, with Node builtins and the bundled zod
library for the rest, which is what keeps the bundles self-contained.

**Client half.** `src/client.ts` registers the locale dictionary, the `main`
panel, and the sidebar icon, and creates a `ProjectStore` over the browser
`ProjectRepository`. A workspace-stores binding creates a browser-local
`WorkItemStore` and supplies the single **host run client** when the project
link changes. `FactoryShell` reads the standard `useWorkspaces`, `useSessions`,
and `renderFactorySlot` props, renders the top navigation bar and the selected
view, and passes the host-backed state down:

- `useHostRuns(hostRunClient, workspaceId)` wraps `createHostRunsController`
  (framework-free, tested): it loads list + selected detail, polls every
  1500 ms only while a listed run is `queued` or `running`, aborts in-flight
  requests on workspace/selection change or dispose, keeps the last good view
  with `unavailable`/`retrying` on a failed poll, and immediately refreshes
  list + detail after start/cancel. Command failures throw a typed
  `HostRunClientError` and do not set the banner.
- Work Items read host run summaries to disable Run while one is active and to
  choose Run / Run again.
- The Runs view renders the host read model; the legacy count comes from a
  read-only browser-storage helper.
- The session catalogue is pure and reads DSH live state (`sessionIds`,
  `archivedSessionIds`, `useSessions`). **Open session** calls DSH's existing
  `uiWorkspace.openSession` only on click. No session title or existence is
  stored.

## Development

Requires Node 24+ (developed on Node 24.24.0). Installation of the dev
toolchain is needed only for development, not for using the plugin:

```sh
npm install      # dev-only: TypeScript, tsdown, DSH 0.3 typings, tests
npm run build    # tsdown -> lib/index.js, lib/planner-role.js, lib/client.js; tsc -> lib/types/*.d.ts
npm run typecheck
npm run lint     # Oxlint with the vendored anti-slop rules
npm run check    # static validation of manifest, exports, built entries, patch, locales, icon
npm test         # node --test (discovers tests/*.test.mjs)
npm run verify   # typecheck + lint + build + check + tests
```

The plugin runtime is written in TypeScript under `src/`. `lib/` holds the
generated bundles and declarations; edit `src/` and rebuild rather than
hand-editing `lib/`. The check, build, and test scripts remain plain `.mjs`
tooling. `npm run lint` enforces the anti-slop rules owned by this repository;
the vendored rule source and its upstream record live under
`tools/oxlint/anti-slop/`.

## Compatibility

- Targeted at DeepSeek Harness 0.4.0-rc series (`engines.dsh: ^0.4.0-rc.1`);
  developed and verified against DSH 0.4.0-rc.1 (host and client type packages
  at 0.4.0-rc.1, Cordis 4.3.0) with Node v24.24.0. The 0.3.0-rc.5 evidence
  remains in the historical spike and smoke records.
- DSH 0.4 removed the subagent structured-output API (`outputSchema` /
  `SubagentResult.structured`) and `Workspace.path`; the host adapter reads one
  strict JSON object from the child's final assistant output, and resolves
  workspace directories through
  `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`.
  New run roots are attached to their workspace with `attachSession`.
- Uses the `slots`, `locale`, `sidebar.panellist`, and workspace client
  contracts, the standard `useSessions` hook, and `uiWorkspace.openSession`;
  host-side it uses `webServer` prefix routes, `workspaceRegistry`, `agents`,
  `subagents`, `agentPresets`, `attachments`, `storageDomain`, `sessions`,
  `subprocess`, `agentDefaultModel`, and `llm` (`sessions` supplies the stage
  child `session/event` activity feed; `llm` supplies the v4 plan model catalog). Light/Full additionally rely on the host's
  `permissionPresets` and `sandboxPolicy` services (checked at start; their
  absence refuses Light/Full with `capability-unavailable`). Light/Full v4 runs
  also need the host's preset registry and model catalog for their plan role
  rows. The
  implementer and reviewer presets mount `@deepseek-ai/dsh-tool-fs`,
  `@deepseek-ai/dsh-tool-fs-search`, and `@deepseek-ai/dsh-tool-bash`, which
  resolve from the running DSH installation rather than from this package's
  dependencies.
- Older Plan v2 run records, v1 browser runs, and existing `.factory` manifests
  remain readable. The storage domain version stays 1 and the new run-record
  fields are optional; a v2 manifest rebuild is byte-identical.
- `zod` 4.6.6 (the running DSH installation's version) is declared as the only
  dependency and is force-bundled into the host entries, so it is not resolved
  at install time.
- `private: true`; delivered as a local directory/bundle, not intended for npm
  publication.

## Limitations

- **Start scope:** Light/Full v4 start with automatic or human approval and a
  new session. Plan, legacy v3, and existing-session runs are refused. Agent
  Teams, SSE, artifact content
  viewing, event browsing, legacy-run migration, a pause control, a cross-plan
  role library, per-task model overrides, persistent role agents, and parallel
  execution beyond the task graph are not implemented. Per-role model selection
  exists only for the v4 plan gate. Only the derived `.factory` record is
  exported (the plan graph is not in its manifest); task integration may create
  merge commits on the
  run branch, while the final completion publish is still a safe fast-forward
  with no arbitrary base-branch update and no force-push. Token usage is
  recorded when the host reports it; currency cost is not computed.
- **Workspace record (`.factory`):** local workspaces only; host `fs` writes
  bypass DSH tool/sandbox policy and do not reach remote/SSH workspaces. Export
  is best-effort (failures are diagnostics), the plugin never edits
  `.gitignore`, and Work Items or the project link are not exported. Deleting
  `.factory/project.json` starts a new project id; copying a repository
  duplicates it. Keep `.factory/runs/` and `.agents/` ignored or committed to
  avoid carrying derived data into later run snapshots.
- **Worktree isolation limit:** child file/shell tools run under DSH's
  `workspace-write` sandbox rooted at the worktree, which also grants the
  platform temp directory. A main working tree located under `/tmp` or
  `os.tmpdir()` is therefore not a hard write boundary for the implementer
  child; use a non-temp workspace when that guarantee matters. Verification
  commands from `.factory/config.json` run with host authority from the worktree
  (not sandbox-confined), so the config must be user-owned/trusted. Reviewer
  read-only access is enforced by tool composition, not by sandbox mode.
- **Verification limits:** Web path verified; **Desktop/Windows unverified**
  (including platform tool composition such as `dsh-tool-pwsh` vs `dsh-tool-bash`);
  the real-page live title/Open session for a programmatic root run is
  unverified (root existence/resume is verified; VM fixtures cover the
  live-title path). The Phase 0 feasibility probes ran on DSH 0.4.0-rc.1/Linux.
- **Storage limit:** with the default `storage-json` `per-record` backend,
  malformed JSON and unaccepted-version run documents are read as absent and
  remain on disk without an error; well-formed schema-invalid records reject at
  open. See [Persistence and legacy](#persistence-and-legacy).
- **Run roots:** each executing run has one prompted DSH Captain/root session
  using the host's default model route and the no-tools Captain preset. The
  Captain receives coordination notices but has no decision or gating
  authority. Stage children run the implementer (write/shell in the worktree) or
  reviewer (read-only) presets; legacy Plan recovery still uses the no-tools
  planner preset.
- **Browser-local:** the project link and Work Items are browser-local, so they
  are not shared across browsers or profiles. Runs are host-owned and shared
  through the host's storage.
- **Preserved legacy runs** are never shown as runs or executed; only the
  notice appears. Work Items remain browser-local; starting a run is not
  possible without the host plugin active.
- **Dependencies:** the host plugin requires all ten injected DSH services;
  when one is absent activation fails and the page's host requests fail
  visibly instead of falling back to browser-local execution.
- **Other:** work items cannot be edited or deleted, and built-in templates
  cannot be edited. Artifact retention/GC is outside M1. Hot reload of newly
  installed bundles is not guaranteed; refresh or restart the Web UI after
  installing. Only the `en` and `zh` locale files are shipped; other DSH
  locales fall back to English.

## Attribution

Plugin structure follows the
[dsh-plugin-dev-skill](https://github.com/green-dalii/dsh-plugin-dev-skill)
reference for DeepSeek Harness plugin authoring.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

## License

[MIT](./LICENSE) © 2026 alfphy
