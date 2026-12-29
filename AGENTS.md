# AGENTS.md

Guidance for agents working in this repository.

## Project

`dsh-agentic-software-factory` is a DeepSeek Harness plugin that provides an agentic software factory.

## Layout

- `src/` — plugin TypeScript sources (`index.ts` host half, `client.ts` client half)
- `lib/` — generated build output (bundles + declarations); do not hand-edit
- `tests/` — test suite (`*.test.mjs`)
- `docs/` — documentation
- `scripts/` — build (`build.mjs`) and static validation (`check.mjs`) scripts
- `tools/oxlint/anti-slop/` — vendored anti-slop Oxlint rules; do not edit them
  during application changes, and keep `UPSTREAM.md` with the source identity

## Conventions

- Keep changes scoped to `src/`, `tests/`, `docs/`, `scripts/`, and `tools/` as appropriate,
  plus build/typecheck config (`tsdown.config.ts`, `tsconfig*.json`) and the
  lint config (`.oxlintrc.json`) and the plugin-root files (`package.json`,
  `cordis.patch.yml`, `icon.svg`, `locale/`, `README.md`) that make the package
  installable.
- Update `src/*.ts` and run `npm run build`; commit the rebuilt `lib/` because the
  package ships prebuilt output and installation runs no build.
- Update `README.md` when user-facing behavior changes.
- Fix lint findings with refactors, not suppressions or weakened rule severity.
- Do not commit secrets or credentials; do not install into a live DSH profile
  or commit unless asked.

## Status

Plugin implementation: native Software Factory sidebar tab and landing panel,
authored in TypeScript and built with `tsdown` + `tsc`. Run `npm run verify`
(typecheck + lint + build + static checks + `node --test`) after changes.
