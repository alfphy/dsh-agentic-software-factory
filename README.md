# dsh-agentic-software-factory

A DeepSeek Harness plugin that adds a **Software Factory** workspace tab. Describe
work once, choose a workflow, and DSH agents plan, implement, verify, and deliver
it in an isolated git worktree.

## Features

- **Work Items** capture what you want built, with an optional prompt template.
- **Light** and **Full** workflows carry the work from brief to delivery. Full
  adds requirements, design, and an independent review.
- Runs are host-owned. Plans can be approved automatically or by you before
  implementation starts.
- Implementation runs as a task graph in separate worktrees, with verification
  and bounded repair.
- Delivery is a safe fast-forward to your starting branch, or a GitHub pull
  request.
- Accepted artifacts are written to `.factory/` in the workspace.
- The UI follows DSH's appearance and supports English and Chinese.

## Requirements

- DeepSeek Harness 0.4.x (Web profile), tested on 0.4.0-rc.1.
- A local, write-capable DSH workspace. The factory snapshots the workspace into
  git and initializes a repository if none exists.
- Git.
- For GitHub pull-request delivery: the GitHub CLI (`gh`) authenticated on the
  host, a clean checked-out workspace, and a git remote.

## Install

The npm package is not published yet. Install from a local checkout:

```sh
dsh plugin --profile web add /absolute/path/to/dsh-agentic-software-factory
```

In the Web UI, **Plugins → Add plugin** accepts the same absolute path. The
package ships prebuilt `lib/`, so installing runs no build.

When published to npm, the package name is `dsh-agentic-software-factory`:

```sh
dsh plugin --profile web add dsh-agentic-software-factory
```

Refresh the Web UI after installing, or restart the DSH Web process if the tab
does not appear. Remove the plugin with:

```sh
dsh plugin --profile web remove dsh-agentic-software-factory
```

A published install is a copy and updates when a newer version is installed. A
local directory install links the checkout, so the running code follows the
working copy.

## Quick start

1. Open the **Software Factory** tab and select a DSH workspace as the
   **Project**.
2. Create a **Work Item** with a title and description.
3. Select **Run** and choose a **Workflow template** (Light or Full), an
   **Approval mode**, and a delivery target.
   - **Auto (agent)** lets the run continue without a plan pause.
   - **Human** waits at **Plan approval** before the Implement stage starts.
   - **Local branch** publishes to your starting branch when that is safe.
   - **GitHub pull request** pushes the run branch and opens or updates a pull
     request.
4. Follow progress in **Runs**. In Human mode, review the task plan, optionally
   adjust each role's model, then **Approve** or **Disapprove**.

Each run starts its own DSH session. The project link and Work Items live in
this browser; runs are stored on the host.

## Workflows

| Workflow | Stages | Best for |
| --- | --- | --- |
| **Light** | Brief → Plan → Implement → Test → Deliver | Focused changes and small features |
| **Full** | Brief → Requirement → Design → Plan → Implement → Test → Review → Deliver | Changes that benefit from requirements, design, and independent review |

The **Plan** stage turns the work into a task graph. Tasks declare
dependencies, write scopes, acceptance criteria, and verification checks. Ready
tasks run in parallel in separate worktrees; the engine enforces write scopes,
runs verification, merges accepted task branches one at a time, and re-runs the
combined verification after each merge. A failed verification or a Full review
that needs revision returns to Implement for repair, up to two rounds.

In **Human** mode, **Plan approval** shows a read-only task preview and a model
selector for each agent role. **Approve** binds the plan, roles, and models.
**Disapprove** lets you request changes (up to three plan revisions) or cancel
the run. **Auto (agent)** records the same approval automatically.

The new-run dialog also offers **Roles and models** for the workflow roles
(Planner, Reviewer, Implementer). Task-role models are chosen at the plan gate.

## Project configuration

Add `.factory/config.json` to the workspace to define verification commands:

```json
{
  "schemaVersion": 1,
  "verify": [
    { "id": "test", "argv": ["npm", "test"] }
  ]
}
```

- `verify` takes 1–16 commands. Each needs a unique `id` and a non-empty `argv`.
- Optional per-command fields: `timeoutMs` (default 600,000) and
  `maxOutputBytes` (default 65,536).
- Commands run directly, without a shell, so use argv tokens.
- `skipHooks: true` skips git hooks for host-driven commits and merges; hooks
  run by default.
- The config is read from the run's base snapshot at start; editing it mid-run
  affects later runs.
- The factory never writes `config.json` or `.factory/plan/`. Commit files under
  `.factory/plan/` when the implementer and reviewer should read them from the
  worktree.

Verification commands run from the worktree with host authority, so use a
trusted `.factory/config.json`.

## Delivery and workspace files

Each run snapshots the workspace into a base commit and works on branch
`factory/<runId>` in a worktree under `.agents/worktrees/<runId>`. The
implementer and reviewer tools are scoped to that worktree; the reviewer is
read-only.

When a run completes, the factory fast-forwards your starting branch to the
implementation commit if the workspace is still on that branch, has no tracked
file edits, and has not moved since the run base. Otherwise the retained branch
and a diagnostic explain what to merge. The run branch is always kept. The
worktree is removed after a completed run; blocked, failed, or cancelled runs
keep it for inspection.

The workspace also gets a derived project record:

```text
<workspace>/.factory/
  project.json          # stable project identity; keep it
  config.json           # your verification commands
  plan/                 # your planning files
  runs/<runId>/
    manifest.json
    artifacts/          # accepted artifacts and the implementation diff
```

DSH storage remains the authoritative run history. `.factory/` export applies to
local workspaces.

## GitHub

The **GitHub** button in the top bar can sign in with GitHub or a personal
access token, list and connect repositories, and clone a repository into a new
workspace. Connecting sets the workspace `origin`; the plugin asks before
replacing an existing origin. Tokens stay in the host credential store.

**GitHub pull request** delivery pushes the retained `factory/<runId>` branch
without force and opens or updates a pull request. It requires a clean checkout,
a detected remote, and authenticated `gh`.

Device-flow sign-in needs a GitHub OAuth App with device flow enabled. Configure
its client id with the `githubClientId` plugin config or the
`DSH_SOFTWARE_FACTORY_GITHUB_CLIENT_ID` environment variable. Personal access
token sign-in works without it.

## Storage

- Runs and run history are host-owned in the `software_factory` storage domain.
  They live outside the browser and are recovered on host restart.
- The project link and Work Items are browser-local and per workspace, so they
  are not shared across browsers or profiles.
- Reopening a completed run lets you inspect its stages, attempts, and accepted
  artifacts. **Open session** opens the run's DSH session when it is available.

## Good to know

- Each run uses a new DSH session.
- Implementer file/shell tools run in DSH's `workspace-write` sandbox rooted at
  the worktree. That sandbox also grants the platform temp directory, so a
  workspace under `/tmp` (or `os.tmpdir()`) is not a hard write boundary for the
  implementer.
- Verification commands are not sandbox-confined; they run with host authority
  from the worktree.
- Reviewer read-only access is enforced by tool composition.
- Web on Linux is the verified path. Desktop and Windows are untested.
- Only English and Chinese UI locales ship; other DSH locales fall back to
  English.

## Development

See [AGENTS.md](AGENTS.md) for the development workflow and
[docs/DETAIL.md](docs/DETAIL.md) for architecture and internals. The package
ships prebuilt `lib/`; `npm run verify` runs typecheck, lint, build, static
checks, and tests.

## Attribution

Plugin structure follows the
[dsh-plugin-dev-skill](https://github.com/green-dalii/dsh-plugin-dev-skill)
reference for DeepSeek Harness plugin authoring.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)

## License

[MIT](./LICENSE) © 2026 alfphy
