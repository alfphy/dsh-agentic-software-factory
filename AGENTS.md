# AGENTS.md

Guidance for agents working in this repository.

## Project

`dsh-agentic-software-factory` is a DeepSeek Harness plugin: a native **Software Factory** workspace tab plus a host-side run pipeline that executes Light/Full workflows in isolated git worktrees.

## Layout

- `src/factory/` — framework-free core: workflow contracts, verification, artifacts, run engine/transitions, and the `.factory` project record. Pure: no React, DOM, DSH, or Node imports.
- `src/host/` — DSH-bound adapters, routes, storage, and plugin lifecycle.
- `src/ui/` — client UI and browser-local stores.
- `lib/` — generated bundles and declarations; do not hand-edit.
- `tests/` — `node --test` suites (`*.test.mjs`).
- `docs/` — detailed documentation (`DETAIL.md`, `DETAIL.zh.md`).
- `scripts/` — build and static validation.
- `tools/oxlint/anti-slop/` — vendored anti-slop Oxlint rules; do not edit them during application changes, and keep `UPSTREAM.md` with the source identity.
- `system_planning/` — research, spikes, and verification records.

Architecture pointers: `docs/DETAIL.md` (full internals), `src/factory/README.md`, and `src/host/README.md`.

## Commands

Requires Node 24+. Installation of the dev toolchain is needed only for development, not for using the plugin.

```sh
npm install
npm run build      # tsdown bundles + tsc declarations -> lib/
npm run typecheck
npm run lint
npm run check      # static checks: manifest, exports, built entries, patch, locales, icon
npm test           # node --test
npm run verify     # typecheck + lint + build + check + tests
```

Run `npm run verify` after changes and treat its result as the verification record. Tests use in-memory fakes and need no DSH process or model call; `host-worktree` runs real git in temporary repositories.

## Conventions

- Keep changes scoped to `src/`, `tests/`, `docs/`, `scripts/`, `tools/`, and the plugin-root files that make the package installable (`package.json`, `cordis.patch.yml`, `icon.svg`, `locale/`, `README.md`, `AGENTS.md`).
- Update `src/*.ts` and run `npm run build`; when committing, include the rebuilt `lib/` — the package ships prebuilt output and installation runs no build.
- Preserve installability: `package.json` must keep `dsh.bundle.patch` and `cordis.patch.yml` must exist.
- Fix lint findings with refactors, not suppressions or weakened rule severity.
- Never hand-edit `lib/` or the vendored `tools/oxlint/anti-slop/` rules; regenerate `lib/` with the build.
- Do not commit secrets or credentials. Do not install into a live DSH profile or commit unless asked.

## Documentation

- `README.md` is user-facing: describe what the plugin is and does, and how to install and use it. Keep it concise and precise. Leave legacy/status logs, test counts, internal architecture, and lists of what the plugin does not do out of the README.
- Put internals in `docs/DETAIL.md` and keep `docs/DETAIL.zh.md` in sync with it.
- Update `README.md` when user-facing behavior changes; update `docs/DETAIL.md` when internals or behavior change.
- Keep contributor and agent guidance in this file; keep layer-specific notes in `src/factory/README.md` and `src/host/README.md`.

## Architecture rules

- `src/factory/` stays framework-free: no React, DOM, DSH, or Node imports. Ports are injected and tests use in-memory fakes.
- `src/host/` owns DSH integration: adapters, storage, routes, presets, and lifecycle. DSH runtime services come from `ctx`; DSH imports are type-only.
- `src/ui/` owns presentation and browser-local stores. Run state is host-owned; the UI reads and commands it through the host client.
- The host plugin activates only when all injected services are present; a missing service must fail visibly, not fall back to browser execution.
- The engine is the only writer of run records and the only scheduler/gate owner. Stage roles and the Captain cannot pass stages or change the schedule.

## Status

Native Software Factory sidebar tab and landing panel, authored in TypeScript and built with `tsdown` + `tsc`.
