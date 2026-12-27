# AGENTS.md — better-pkg-types

Guidance for AI coding agents working in this repository.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at <https://viteplus.dev/guide/>.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp run test`: format, lint, types, knip, tests and coverage.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

## Layout

| Path | Content |
| --- | --- |
| `src/index.ts` | the only entry; re-exports flat names |
| `src/find.ts`, `src/_search.ts`, `src/installed.ts` | searches for a file in a directory and above it |
| `src/document.ts`, `src/_edit-json.ts`, `src/_edit-yaml.ts` | reads, checks and writes a file. Every reader and writer uses it |
| `src/package-json.ts`, `src/package.ts` | the `package.json` schema, and its functions |
| `src/dependencies.ts`, `src/sort-package.ts`, `src/_sort.ts` | dependency edits and package field ordering |
| `src/catalog.ts` | workspace dependency catalogs and range resolution |
| `src/version.ts` | npm-style package version bumps |
| `src/workspace.ts`, `src/_workspace-*.ts` | workspace definitions, package discovery and dependency graphs |
| `src/tsconfig-json.ts`, `src/tsconfig.ts`, `src/resolve-tsconfig.ts` | TypeScript config schema, file I/O and inheritance |
| `src/git-config.ts`, `src/_git-config-text.ts` | Git config parsing, editing and file I/O |
| `src/_types.ts` | literal result types |
| `src/errors.ts` | tagged errors |
| `docs/adr/0001-design.md` | why the API is what it is. Read it before you change a public type, a schema or an error |
| `.agents/traits/`, `tools/oxlint/` | Effect style rules, and the lint plugins that enforce them (vendored) |

## Rules

- **Never write a decoded value.** Decoding a struct moves the known keys to the front. Write the parsed input.
- **Never lose user text:** a write changes only what changed, and is parsed again before it is saved.
- **Files go through `FileSystem` and `Path`.** No `node:` import in `src/`. The caller provides the platform layer.
- **No cache across calls and no shared mutable state.** A single resolution can reuse completed layers. A caller that wants a cache uses `Effect.cached` or `Cache`.
- **Every failure is a tagged error; a search without a result is `Option.none()`.**
- **Fix the code before you disable a lint rule.** A disable needs a reason next to it.
- Conventional Commits.

## Commands

```bash
vp run test     # the full gate, also run by the commit hook and CI
vp run fix      # lint fixes, format
vp run build    # dist/, checked by attw and publint
```

## Gotchas

- `vp install` runs `prepare`, which patches `tsrs` and Oxlint with the Effect rules (`@effect/tsgo`). After `--ignore-scripts` those rules do not exist.
- Vite+ type-checks and lints on `tsrs`, which Vite+ pins. `vite-plus` and `@effect/tsgo` must move together because tsgo supports only certain Oxlint and tsrs versions.
- `vite` is an alias of `@voidzero-dev/vite-plus-core`. Leave it.
- Use pnpm through `vp`, never npm or yarn.
