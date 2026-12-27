# better-pkg-types

Find, check and edit package manifests, TypeScript configs and Git configs with Effect.

Status: 0.x, not published yet.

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

## Find files and the workspace root

```js
const manifest = await run(Pkg.findNearestFile(["package.json", "package.yaml"]));
const lockfile = await run(Pkg.findLockfile());
const workspace = await run(Pkg.findWorkspace());
console.log({ manifest, lockfile, workspace });
```

## Resolve a TypeScript config with extends

```js
const config = await run(Pkg.resolveTsconfig());
console.log(config.files); // Base configs first, then your config.
console.log(config.value.compilerOptions);
```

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
| `findInstalledPackage` | Finds an installed package manifest in `node_modules`. |
| `makePackage` | Creates a document for a new package file. |
| `readPackage` | Checks documented package fields and can require named fields. |
| `readPackageAs` | Reads a package file with a schema you supply. |
| `writePackage` | Checks and saves a package document. |
| `updatePackage` | Reads, changes and saves a package document. |
| `sortPackage` | Sorts package fields and dependency and script names. |
| `makeTsconfig` | Creates a document for a new TypeScript config. |
| `readTsconfig` | Checks documented TypeScript config fields and can require named fields. |
| `readTsconfigAs` | Reads a TypeScript config with a schema you supply. |
| `writeTsconfig` | Checks and saves a TypeScript config document. |
| `updateTsconfig` | Reads, changes and saves a TypeScript config document. |
| `resolveTsconfig` | Follows `extends` and returns the merged config and its source files. |
| `findGitConfig` | Finds the Git config for the current repository. |
| `parseGitConfig` | Parses Git config text. |
| `readGitConfig` | Finds and reads the Git config. |
| `getGitConfigValue` | Returns the last value of a Git key. |
| `getGitConfigValues` | Returns all values of a Git key in file order. |
| `setGitConfigValues` | Replaces a Git key’s values in the document. |
| `writeGitConfig` | Saves the Git config document. |

Searches return `Option.none()` when there is no match.

## Errors

| Error             | When it happens                                                      |
| ----------------- | -------------------------------------------------------------------- |
| `FileNotFound`    | A reader cannot find a required file.                                |
| `InvalidSyntax`   | The parser cannot read the file.                                     |
| `InvalidContent`  | A value fails schema validation or a required field is missing.      |
| `UnsafeWrite`     | The edited text cannot be saved with the requested value.            |
| `CircularExtends` | A TypeScript config extends itself, directly or through other files. |
| `InvalidGitKey`   | A Git key has the wrong form.                                        |
| `PlatformError`   | A filesystem operation fails.                                        |
| `BadArgument`     | The platform rejects an argument, such as an invalid file URL.       |

[Design](docs/adr/0001-design.md) · [Credits](CREDITS.md)
