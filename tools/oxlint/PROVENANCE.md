# Provenance

## Own lint and format base

`tools/oxlint/` and `vite.config.ts` come from [better-ufo](https://github.com/silverfish2525/better-ufo), which vendored the plugins below. All Oxlint categories are at `error`, with the exceptions that `base.ts` lists.

## Official Effect-native presets

`vite.config.ts` extends `recommended` and `effectNative` from `@effect/tsgo/oxlint-presets` 0.80.0. `base.ts` turns off the few rules that conflict with this repository.

## Plugin API and versions

The Oxlint plugins import `vite-plus/lint/plugins`; `@oxlint/plugins` is not a separate dependency. `vite-plus` is pinned to `1.12.0`, `@effect/tsgo` to `0.80.0`, Vite+ pins `tsrs` to `7.1.0`, and `vite` is aliased to `npm:@voidzero-dev/vite-plus-core@8.4.5000`.

## Vendored from rat-stack

Vendored from [joelhooks/rat-stack](https://github.com/joelhooks/rat-stack) at commit `0f6ca4b38440d758cf0a80f54621eb101317c1ed` (2026-12-09), MIT licensed. See `LICENSE-rat-stack`.

### Copied verbatim

- `anti-slop/**` from `tools/oxlint/anti-slop/**` (itself vendored from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) at `c44ef22ca116d0ba62a3ff663a0bd13a3f3fa40b`; see `anti-slop/UPSTREAM.md` and `anti-slop/LICENSE`).
- `landmines/**` from `tools/oxlint/landmines/**` (itself vendored from [interfere-inc/landmines](https://github.com/interfere-inc/landmines) at `2536897dfd8cd57fb33b1eeadbb42b58a7f9de13`; see `landmines/UPSTREAM.md` and `landmines/LICENSE`).

### Copied unchanged

- `oxlint-plugin-effect-tests.ts` from `scripts/oxlint-plugin-effect-tests.ts`.
- `oxlint-plugin-no-comments.ts` from `scripts/oxlint-plugin-no-comments.ts`.

## effect-traits

- `tools/oxlint/effect-traits/**` is copied from [devinjameson/effect-traits](https://github.com/devinjameson/effect-traits) at commit `4ca5a38` (2026-12-19), as carried by malsync-ext. Only the `effect` plugin is copied (`effect.ts`, `source.ts`, and `effect/**`); `effect-ui.ts` and its rules are omitted because this repository has no UI.
- `.agents/traits/**` is copied unchanged from the same source at the same commit, except files about a UI, services, layers, folder barrels, `Function.dual` or malsync. Excluded from formatting and lint in `vite.config.ts`.
- The source has no `LICENSE` file, but its README explicitly tells projects to copy and commit the rules into their repositories. The `effect` plugin rules are registered at `error`: `dispatch-unions-exhaustively`, `keep-effect-import-names`, `prefer-effect-array-helpers`, `separate-yields-from-the-return` and `use-named-combinators`.

## Not copied

- The tests of the vendored rules, and the `landmines` budget baseline: nothing here runs them.
- `oxlint-plugin-patterns.ts`, `oxlint-plugin-boundaries.ts`, `oxlint-plugin-project.ts` and `oxlint-plugin-page-dom.ts`: specific to other repositories and not part of this library.
