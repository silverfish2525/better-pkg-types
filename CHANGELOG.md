# Changelog

All notable changes to this project will be documented in this file.

## v0.1.0 (unreleased)

### v0.1.0 Added

- Find project files, workspace roots, lockfiles and installed packages.
- Read and validate package files in JSON, JSONC, JSON5 and YAML.
- Require specific fields or supply your own Effect schema.
- Sort package fields, scripts and dependencies.
- Add and remove dependencies with `addDependency` and `removeDependency`, including optional peer metadata.
- Discover workspace definitions, packages and dependency graphs with `readWorkspace`, `readWorkspacePackages` and `readWorkspaceGraph`.
- Resolve TypeScript config inheritance and project reference paths.
- Read and edit repeated Git config values.
- Keep comments, indentation, line endings and byte order marks when editing files.
- Detect changes made by another writer before saving.

- Type more package and TypeScript config fields, including watch options and compiler profiling paths.
- Read pnpm, Bun and Yarn dependency catalogs and resolve catalog ranges.
- Bump package versions with npm-style release and prerelease rules.
