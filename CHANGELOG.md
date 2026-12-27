# Changelog

All notable changes to this project will be documented in this file.

## v0.1.0 (2026-12-27)

The first release: a rewrite of [pkg-types](https://github.com/unjs/pkg-types) for [Effect](https://effect.website) 4. The [design](https://github.com/silverfish2525/better-pkg-types/blob/main/docs/adr/0001-design.md) explains the differences.

### v0.1.0 Added

- **Read and check** `package.json`, `package.json5`, `package.yaml` and `tsconfig.json`. A wrong field is a typed error. Require fields, or read with your own schema.
- **Edit files and keep the rest.** Comments, key order, indentation and line endings stay. A write fails if the file changed after it was read.
- **Find** the nearest or furthest file, the lockfile, the workspace root and installed packages.
- **`resolveTsconfig`** follows `extends` by the rules of TypeScript. All options of TypeScript 5 to 7 have types.
- **Git config:** read, change and write, with repeated keys, worktrees and submodules.
- **Dependencies:** `addDependency` and `removeDependency` by the rules of npm, and `sortPackage`.
- **Workspaces:** packages, dependency graph and build order for pnpm, npm, Yarn, Bun, Lerna, Rush and Deno.
- **Catalogs** of pnpm, Bun and Yarn, and **`bumpVersion`** with the exact new version in the type.
