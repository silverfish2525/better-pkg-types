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

Files go through `FileSystem` and `Path`. Both services are unstable in Effect, so our functions are marked `@stability unstable`, and the package stays on 0.x until they are stable. The package works on each platform that has these layers. Besides the `effect` peer, the only dependency is `yaml`, which lets edits keep YAML comments.

### 2. Content is checked, not asserted

`PackageJson` is a schema: the documented fields, and every other field as JSON. A wrong field fails with `InvalidContent`, which lists every wrong field.

Checked against 2585 published packages from local projects: 2552 pass. The other 33 break the npm or Node.js documentation. Ten have an `exports` target without `./`, which Node.js refuses. So there are two readers:

- `readPackage` checks every documented field. For your own package.
- `readPackageAs(schema)` checks only the fields in your schema. For a package you do not control.

### 3. Reading gives a `Document`

A `Document` has the `value`, the `path`, the `format` and the original `text`. A new document starts with empty text. Readers can require documented fields and include those fields in the result type.

`Schema` puts the known keys of a struct first when it decodes. That would reorder the whole file on each update. So `read` returns the parsed input after the check, not the decoded copy. This works because the schemas here do not transform values.

### 4. A write changes only what changed

Each write changes only what changed and keeps comments on retained entries. The writer parses the new text and compares it with the requested value before saving. If that check fails, it reports `UnsafeWrite` and leaves the file intact.

### 5. A search gives an `Option`, a reader fails

No file is a normal result of a search, so `findNearestFile` gives `Option.none()`. A reader needs the file, so it fails with `FileNotFound`.

A search starts at `from`, a path or a `file:` URL. It never leaves the innermost `node_modules`, so a package does not find the files of the project that installed it. pkg-types stops at the outermost one, and never looks in the root directory. Only a missing file counts as "not found"; for example, a denied permission is a `PlatformError`.

### 6. No cache

`Effect.cached` and `Cache` do this better, and the caller knows when a file changes.

### 7. Changes are values

`updatePackage` takes `(value) => value`. pkg-types gives the callback a proxy that adds missing objects. A spread does the same and the types stay true: `{ ...value, scripts: { ...value.scripts, test: "vitest" } }`.

### 8. Literal types follow the result

A type parameter connects an input with an output. A literal type is never wrong. For example, a fixed file name narrows the found path, and a Git key that is known to be valid cannot fail with `InvalidGitKey`.

### 9. Git config uses its own parser

The parser follows Git's quoting, escaping, continuation and repeated-key rules. It was checked against Git 2.54 on 1500 random files. It does not follow `include`.

### 10. Installed packages use node_modules

The search checks `node_modules` in the start directory and its ancestors. Yarn Plug'n'Play uses a different lookup.

### 11. TypeScript config inheritance

The rules for `extends` were checked against TypeScript's `--showConfig`. The result contains the merged config and the files read, with paths resolved from their source files. It does not add default values.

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
| `readTSConfig`, `writeTSConfig` | `readTsconfig`, `readTsconfigAs`, `writeTsconfig`, `updateTsconfig` |
| `definePackageJSON`, `defineTSConfig` | `makePackage`, `makeTsconfig` |
| `parseGitConfig` | `parseGitConfig` |
| `stringifyGitConfig` | `setGitConfigValues` and `config.text` |
| Git config lookup and I/O | `findGitConfig`, `readGitConfig`, `writeGitConfig`, `getGitConfigValue`, `getGitConfigValues` |
| Installed package lookup | `findInstalledPackage` |
| TypeScript config inheritance | `resolveTsconfig` |

## Limits

The package searches `node_modules` and does not support Yarn Plug'n'Play. Git config reads do not follow `include`. JSON edits do not preserve duplicate keys. A comment attached to a removed entry goes away with that entry.
