# ADR 0001: the design of better-pkg-types

Status: accepted, 2026-12-27.

## Context

[pkg-types](https://github.com/unjs/pkg-types) finds, reads and writes `package.json`, `tsconfig.json`, lockfiles and git config. Effect has the parts (`FileSystem`, `Path`, parsers, `Schema`), but nothing that joins them for these files. pkg-types 2.4.0 has these problems:

- It returns `parsed as PackageJson`. `"name": 123` has the type `string`.
- A missing file, a syntax error and a failed permission are all an untyped rejection.
- It fills a global cache even when caching is off ([#292](https://github.com/unjs/pkg-types/issues/292)).
- A relative directory is resolved as a module name, so it can fail ([#297](https://github.com/unjs/pkg-types/issues/297)).
- It writes a file with comments back without them.
- Its types refuse `null` in `exports`, which Node.js documents.

## Decisions

### 1. The platform comes from the caller

Files go through `FileSystem` and `Path`. Both services are unstable in Effect, so our functions are marked `@stability unstable`, and the package stays on 0.x until they are stable. The package works on each platform that has these layers. Besides the `effect` peer, the only dependency is `yaml`, which lets edits keep YAML comments. `yaml` is loaded only when an existing YAML file is changed.

### 2. Content is checked, not asserted

`PackageJson` is a schema: the documented fields, and every other field as JSON. A wrong field fails with `InvalidContent`, which lists every wrong field.

Checked against 2585 published packages from local projects: 2552 pass. The other 33 break the npm or Node.js documentation. Ten have an `exports` target without `./`, which Node.js refuses. So there are two readers:

- `readPackage` checks every documented field. For your own package.
- `readPackageAs(schema)` checks only the fields in your schema. For a package you do not control.

### 3. Reading gives a `Document`

A `Document` has the `value`, the `path`, the `format` and the original `text`. A new document starts with empty text. Readers check every required field at runtime. Only tuple elements with a single literal field name narrow the result type.

`Schema` puts the known keys of a struct first when it decodes. That would reorder the whole file on each update. So `read` returns the parsed input after the check, not the decoded copy. This works because the schemas here do not transform values.

### 4. A write changes only what changed

Each write changes only what changed and keeps comments on retained entries. The writer parses the new text and compares it with the requested value before saving. If that check fails, it reports `UnsafeWrite` and leaves the file intact.

Writers compare the current text with the text they read and fail with `FileChanged` if it differs or a new file already exists. Git keeps the original text in `source` while edits change `text`. A write or update returns the saved document for the next edit. Another writer can still change the file between the check and the write.

### 5. A search gives an `Option`, a reader fails

No file is a normal result of a search, so `findNearestFile` gives `Option.none()`. A reader needs the file, so it fails with `FileNotFound`.

A search starts at `from`, a path or a `file:` URL. It never leaves the innermost `node_modules`, so a package does not find the files of the project that installed it. pkg-types stops at the outermost one, and never looks in the root directory. Only a missing file counts as "not found"; for example, a denied permission is a `PlatformError`.

### 6. No cache across calls

`Effect.cached` and `Cache` do this better, and the caller knows when a file changes.

### 7. Changes are values

`updatePackage` takes `(value) => value`. pkg-types gives the callback a proxy that adds missing objects. A spread does the same and the types stay true: `{ ...value, scripts: { ...value.scripts, test: "vitest" } }`.

### 8. Literal types follow the result

A type parameter connects an input with an output. A literal type is never wrong. For example, a fixed file name narrows the found path, and a Git key that is known to be valid cannot fail with `InvalidGitKey`.

TypeScript config writers check literal compiler option choices against known compiler values, ignoring case, and readers keep returning wide strings so future compiler values can round-trip.

The overloaded dependency and Git helpers dispatch by argument count through a typed helper. This lets the compiler check their implementations, which `Function.dual`'s broad function constraints would allow to return unrelated values.

Version and package manager template types approximate the SemVer grammar. The schemas check the version syntax when reading and writing. Numeric components must be finite to fit the template type.

### 9. Git config uses its own parser

The parser follows Git's quoting, escaping, continuation and repeated-key rules. It was checked against Git 2.54 on 1500 random files. It does not follow `include`.

### 10. Installed packages use node_modules

The search checks `node_modules` in the start directory and its ancestors. Yarn Plug'n'Play uses a different lookup.

For `exports`, an exact key wins. Patterns with a longer prefix before `*` come first, then longer keys. Targets must start with `./`. The rest of the target and the wildcard match cannot contain `.`, `..` or `node_modules` segments, including percent-encoded forms. A package’s `tsconfig` field can select a JSON file or directory config, with the package’s own `tsconfig.json` as fallback. Config lookup stays inside the package, including when following symbolic links.

### 11. TypeScript config inheritance

The rules for `extends` were checked against TypeScript's `--showConfig`. The result contains the merged config and the files read, with paths resolved from their source files. It does not add default values. Each call stores completed layers in a local map in dependency order. A shared base appears once in the file list and contributes to each branch of the merge. Only the root config supplies project references, whose paths become absolute.

### 12. Workspaces and dependencies

Workspace definitions use the nearest ancestor that contains the nearest package at or above the start. A start that is itself a workspace root counts regardless of its patterns. The source order within each directory is pnpm, package.json, Lerna, Rush, then Deno. Package manifests are read with just the fields that the graph needs. Invalid field values are omitted and invalid file syntax reports the path.

The graph combines the four dependency lists. A dependency name matching a workspace package creates a link regardless of its range. Only the `workspace:` protocol can point to another workspace package by alias or relative path. The order puts dependencies first using Effect Graph, with nodes and links added in string order. Self-dependencies are ignored.

Dependency edits move packages between the production, development and optional lists. Peer dependencies have their own list and metadata. The edited lists are sorted by name. A new field is inserted before the first documented field that follows it in the package field order.

### 13. Catalogs and version bumps

Catalogs use the config for the workspace manager. The empty catalog name and `default` select the default catalog, and named references trim whitespace around the name. In Bun manifests, workspace catalog fields take precedence over the corresponding top-level fields. Catalog lookup is pure and leaves non-catalog ranges unchanged.

Version bumps use npm's release rules and return a new package value. Effect SemVer handles parsing and release arithmetic. A concrete three-component version and a stable release operation retain the new version as a literal type.

## Mapping from pkg-types

| pkg-types | better-pkg-types |
| --- | --- |
| `readPackage`, `readPackageJSON` | `readPackage`, `readPackageAs` |
| `writePackage`, `writePackageJSON` | `writePackage` |
| `updatePackage` | `updatePackage` |
| `sortPackage` | `sortPackage` |
| `normalizePackage` | not needed: the schema refuses a dependency field that is not an object |
| `findPackage`, `resolvePackageJSON` | `findNearestFile(["package.json"])` |
| `findFile`, `findNearestFile`, `findFarthestFile` | `findNearestFile`, `findFurthestFile` |
| `resolveLockfile` | `findLockfile` |
| `findWorkspaceDir` | `findWorkspace` |
| Proposed `resolveWorkspace`, `resolveWorkspacePackages`, `resolveWorkspaceGraph` | `readWorkspace`, `readWorkspacePackages`, `readWorkspaceGraph` |
| Proposed dependency mutation utilities | `addDependency`, `removeDependency` |
| `readTSConfig`, `writeTSConfig` | `readTsconfig`, `readTsconfigAs`, `writeTsconfig`, `updateTsconfig` |
| `definePackageJSON`, `defineTSConfig` | `makePackage`, `makeTsconfig` |
| `parseGitConfig` | `parseGitConfig` |
| `stringifyGitConfig` | `setGitConfigValues` and `config.text` |
| Git config lookup and I/O | `findGitConfig`, `readGitConfig`, `writeGitConfig`, `getGitConfigValue`, `getGitConfigValues` |
| Installed package lookup | `findInstalledPackage` |
| TypeScript config inheritance | `resolveTsconfig` |

## Limits

Edits support up to 100 nested collections. Deeper edits fail with `UnsafeWrite`. JSON files deeper than 4096 levels and inputs that exhaust the parser or decoder stack fail with `InvalidSyntax`. Git keys and values cannot contain NUL.

The package searches `node_modules` and does not support Yarn Plug'n'Play. Git config reads do not follow `include`. JSON edits do not preserve duplicate keys. A comment attached to a removed entry goes away with that entry.

Workspace globs are relative to the root. Absolute patterns and patterns with parent directory segments such as `../x` are skipped. Graph links describe declared relationships without resolving versions or package manager settings.
