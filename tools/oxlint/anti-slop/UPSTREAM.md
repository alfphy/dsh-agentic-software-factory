# Vendored anti-slop

Source: [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop), commit
`63dbb09f73438e550a6991dc6d778f979ffbf183` (2026-11-20).

Copied from the upstream skill bundle `skills/install-anti-slop/assets/anti-slop/`.
The bundle relocates `src/rules/` and `src/shared/` to `rules/` and `shared/`
and carries the vendored ESLint Stylistic padding-line rule under
`vendor/eslint-stylistic/`.

Verified on install: the copied bundle files, and the bundle against upstream
`src/` at the commit above, matched with no differences. This directory also
carries the upstream root `LICENSE` and this provenance record. The vendored
`vendor/eslint-stylistic/UPSTREAM.md` and its `LICENSE` retain their own
provenance.

## Installed entry points

- `index.ts` — the generic plugin; registered in `.oxlintrc.json` as
  `anti-slop`.
- `effect/index.ts` — the optional Effect plugin; installed but **not**
  registered, because this package does not depend on `effect`.

## Local policy

- `.oxlintrc.json` enables every generic anti-slop rule at `error`, plus the
  native companion rule `oxc/no-accumulating-spread`.
- Application-specific ignores (`lib/**`, `.planning/**`) and agent-tooling
  directories live in `.oxlintrc.json`; they are not edits to the rules.
- No vendored rule source was changed. Report future fixes here as local
  deviations before applying them.
- Upstream's focused rule tests are not vendored; the skill bundle does not
  ship them. Verification is through `npm run lint` plus the repository's
  `npm run verify`.

## Dependencies and checks

`oxlint` and `@oxlint/plugins` are pinned to the same version, `1.99.0`, so
future upgrades move together. On 2026-12-27, `npm run lint` reported no
findings and `npm run verify` passed for the refactored tree.
