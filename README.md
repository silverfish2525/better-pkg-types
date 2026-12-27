# better-pkg-types

Find, check and edit package manifests, TypeScript configs and Git configs with Effect.

Status: 0.x. The API can change in a minor version, because Effect marks its file system modules as unstable.

## Install

```sh
pnpm add better-pkg-types effect @effect/platform-node
```

Put this setup at the top of your script. The examples start in the current directory.

```js
import { NodeServices } from "@effect/platform-node";
import * as Pkg from "better-pkg-types";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const run = (effect) => Effect.runPromise(effect.pipe(Effect.provide(NodeServices.layer)));
```

## Read your package

```js
const { value } = await run(Pkg.readPackage({ require: ["name"] }));
const name = value.name; // string
console.log(name);
```

To treat a missing package as optional, catch its error tag. Syntax and platform errors still fail.

```js
const packageIfPresent = await run(
  Pkg.readPackage().pipe(
    Effect.asSome,
    Effect.catchTag("FileNotFound", () => Effect.succeedNone)
  )
);
```

## Update a file and keep its comments

```js
await run(
  Pkg.updateTsconfig((value) => ({
    ...value,
    compilerOptions: { ...value.compilerOptions, strict: true },
  }))
);
```

## Read a package you do not control

```js
const Manifest = Schema.Struct({ version: Schema.String });
const dependency = await run(
  Pkg.readPackageAs(Manifest, {
    from: "node_modules/effect/package.json",
  })
);
console.log(dependency.version);
```

Tool fields such as `prettier`, `jest` and `eslintConfig` remain JSON. Extend `PackageJsonFields` to check a field you use.

```js
const CustomPackage = Pkg.PackageJsonFields.mapFields((fields) => ({
  ...fields,
  deployRegion: Schema.String,
}));
const { deployRegion } = await run(Pkg.readPackageAs(CustomPackage));
```

## Find files and the workspace root

```js
const manifest = await run(Pkg.findNearestFile(["package.json", "package.yaml"]));
const lockfile = await run(Pkg.findLockfile());
const workspace = await run(Pkg.findWorkspace());
console.log({ manifest, lockfile, workspace });
```

## Edit dependency lists

```js
const added = Pkg.addDependency({}, { name: "vitest", range: "^5.0.0", type: "Dev" });
const withoutVitest = Pkg.removeDependency(added, { name: "vitest" });
console.log(added.devDependencies, withoutVitest);
```

Use `addDependency(options)` or `removeDependency(options)` as a callback to `updatePackage` to save the change.

## Read the workspace graph

Run this in the root or a member of a workspace defined by pnpm, npm, Yarn, Bun, Lerna, Rush or Deno.

```js
const graph = await run(Pkg.readWorkspaceGraph());
console.log(graph.dependenciesOf("web"));
console.log(graph.order); // A Result with the dependency order or a WorkspaceCycle.
```

## Resolve a TypeScript config with extends

```js
const config = await run(Pkg.resolveTsconfig());
console.log(config.files); // Base configs first, then your config.
console.log(config.value.compilerOptions);
```

The TypeScript config writers check literal compiler option choices while accepting strings read from existing files.

## Read and change a Git config value

```js
const config = await run(Pkg.readGitConfig());
const origin = await run(Effect.fromResult(Pkg.getGitConfigValue(config, "remote.origin.url")));
console.log(origin);
const changed = await run(
  Effect.fromResult(
    Pkg.setGitConfigValues(config, "remote.origin.url", ["https://example.com/repo.git"])
  )
);
await run(Pkg.writeGitConfig(changed));
```

## Functions

| Function | What it does |
| --- | --- |
| `findNearestFile` | Finds the closest file with a given name. |
| `findFurthestFile` | Finds the matching file furthest up the directory tree. |
| `findLockfile` | Finds the nearest supported lockfile. |
| `findWorkspace` | Finds the workspace directory and the marker that identifies it. |
| `readCatalogs` | Reads pnpm, Bun or Yarn workspace dependency catalogs. |
| `resolveCatalogRange` | Resolves a catalog reference to a range for the named dependency. |
| `readWorkspace` | Reads the nearest workspace definition that contains the start directory. |
| `readWorkspacePackages` | Reads member manifests with the root package first, then by path. |
| `readWorkspaceGraph` | Lists direct links between named members and computes their dependency order. |
| `findInstalledPackage` | Finds an installed package manifest in `node_modules`. |
| `makePackage` | Creates a document for a new package file. |
| `readPackage` | Checks documented package fields and can require named fields. |
| `readPackageAs` | Reads a package file with a schema you supply. |
| `writePackage` | Checks and saves a package document and returns it with the new text. |
| `updatePackage` | Reads, changes and returns the saved package document. |
| `bumpVersion` | Returns the package with its next npm-style version. |
| `addDependency` | Adds or moves a production, development, optional or peer dependency. |
| `removeDependency` | Removes a dependency from one list or from all lists. |
| `sortPackage` | Sorts package fields and dependency and script names. |
| `makeTsconfig` | Creates a document for a new TypeScript config. |
| `readTsconfig` | Checks documented TypeScript config fields and can require named fields. |
| `readTsconfigAs` | Reads a TypeScript config with a schema you supply. |
| `writeTsconfig` | Checks and saves a TypeScript config and returns it with the new text. |
| `updateTsconfig` | Reads, changes and returns the saved TypeScript config. |
| `resolveTsconfig` | Merges inherited configs, resolves reference paths and lists each file once, most general first. |
| `findGitConfig` | Finds the Git config for the current repository. |
| `parseGitConfig` | Parses Git config text. |
| `readGitConfig` | Finds and reads the Git config. |
| `getGitConfigValue` | Returns the last value of a Git key. |
| `getGitConfigValues` | Returns all values of a Git key in file order. |
| `setGitConfigValues` | Replaces a Git key’s values in the document. |
| `writeGitConfig` | Saves the Git config and returns it with `source` set to the saved text. |

Searches return `Option.none()` when there is no match.

Use the document returned by a write or update for the next edit. Git edits change `text` and keep the original `source` until you save. Writers check for intervening changes just before saving. Another process can still write between the check and the save.

Only single field names in a literal tuple narrow the result of `require`. Use `as const` when storing the list in a variable. Package versions and the version in `packageManager` must follow SemVer 2.0.0.

## Errors

| Error | When it happens |
| --- | --- |
| `FileNotFound` | A reader cannot find a required file. |
| `FileChanged` | The file changed, disappeared or already exists for a new document. Read it again and repeat the edit. |
| `InvalidSyntax` | The parser cannot read the file. |
| `InvalidContent` | A value fails schema validation or a required field is missing. |
| `UnsafeWrite` | The edit cannot preserve the requested value, exceeds 100 levels or includes a NUL in a Git value. |
| `MissingCatalogEntry` | A catalog has no range for the named dependency. |
| `InvalidVersion` | A package version is missing or cannot be bumped. |
| `DuplicatePackage` | Two workspace packages declare the same name. |
| `WorkspaceCycle` | The graph has a dependency cycle. Appears in `graph.order`. |
| `CircularExtends` | A TypeScript config extends itself, directly or through other files. |
| `InvalidGitKey` | A Git key has the wrong form. |
| `PlatformError` | A filesystem operation fails. |
| `BadArgument` | The platform rejects an argument, such as an invalid file URL. |

[Design](docs/adr/0001-design.md) · [Credits](CREDITS.md)
