import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PathFilter from "effect/PathFilter";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import * as Search from "./_search";
import * as Document from "./document";

/** The manager that defines the workspace. */
export type WorkspaceManager = "Bun" | "Deno" | "Lerna" | "Npm" | "Pnpm" | "Rush" | "Yarn";

/** The file and patterns that define a workspace. */
export interface WorkspaceDefinition {
  readonly directory: string;
  readonly file: string;
  readonly manager: WorkspaceManager;
  readonly patterns: readonly string[];
}

const strings = Schema.is(Schema.Array(Schema.String));
const withPackages = Schema.is(Schema.Struct({ packages: Schema.Array(Schema.String) }));
const withMembers = Schema.is(Schema.Struct({ members: Schema.Array(Schema.String) }));
const withProjects = Schema.is(Schema.Array(Schema.Struct({ projectFolder: Schema.String })));

const sources = {
  "pnpm-workspace.yaml": "Pnpm",
  "package.json": "Npm",
  "lerna.json": "Lerna",
  "rush.json": "Rush",
  "deno.json": "Deno",
  "deno.jsonc": "Deno",
} as const;

export const definitionNames = Record.keys(sources);

const definitionFields = Schema.Struct({
  packageManager: Schema.optionalKey(Schema.Unknown),
  packages: Schema.optionalKey(Schema.Unknown),
  projects: Schema.optionalKey(Schema.Unknown),
  workspace: Schema.optionalKey(Schema.Unknown),
  workspaces: Schema.optionalKey(Schema.Unknown),
});

const patternsOf = (manager: WorkspaceManager, value: typeof definitionFields.Type) => {
  if (manager === "Npm") {
    const { workspaces } = value;

    return withPackages(workspaces)
      ? workspaces.packages
      : Option.getOrUndefined(Option.liftPredicate(workspaces, strings));
  }

  if (manager === "Deno") {
    const { workspace } = value;

    return withMembers(workspace)
      ? workspace.members
      : Option.getOrUndefined(Option.liftPredicate(workspace, strings));
  }

  if (manager === "Rush") {
    return withProjects(value.projects)
      ? value.projects.map((project) => project.projectFolder)
      : undefined;
  }

  return strings(value.packages) ? value.packages : undefined;
};

const declaredManagers = { bun: "Bun", npm: "Npm", pnpm: "Pnpm", yarn: "Yarn" } as const;
const isDeclaredManager = Schema.is(Schema.Literals(Record.keys(declaredManagers)));

const packageManager = Effect.fnUntraced(function* (
  directory: string,
  declared: string | undefined
) {
  const declaredName = declared?.split("@")[0];

  if (isDeclaredManager(declaredName)) {
    return declaredManagers[declaredName];
  }

  const lockfile = yield* Effect.findFirst(["yarn.lock", "bun.lock", "bun.lockb"], (name) =>
    Search.findFileIn(directory, name).pipe(Effect.map(Option.isSome))
  );

  return Option.match(lockfile, {
    onNone: () => "Npm" as const,
    onSome: (name) => (name === "yarn.lock" ? ("Yarn" as const) : ("Bun" as const)),
  });
});

const packageFiles = ["package.json", "package.json5", "package.yaml"] as const;

/** @stability unstable */
export const manifestIn = Effect.fnUntraced(function* (
  directory: string,
  manager: WorkspaceManager
) {
  const path = yield* Path.Path;
  const names = manager === "Deno" ? [...packageFiles, "deno.json", "deno.jsonc"] : packageFiles;

  const file = yield* Effect.findFirst(
    names.map((name) => path.join(directory, name)),
    Search.isFile
  );

  return file;
});

const filterFor = (patterns: readonly string[]) => {
  const rules = patterns.flatMap((pattern) => {
    const excluded = pattern.startsWith("!");
    const glob = (excluded ? pattern.slice(1) : pattern).replace(/\/+$/u, "");

    if (glob === "" || glob === ".") {
      return [];
    }

    const compiled = Result.try({
      try: () =>
        excluded ? PathFilter.exclude(glob) : PathFilter.include(glob, { directoryOnly: true }),
      catch: () => "Invalid workspace pattern",
    });

    return Result.match(compiled, { onFailure: () => [], onSuccess: (rule) => [rule] });
  });

  return PathFilter.select([
    ...rules,
    PathFilter.exclude("**/node_modules", { directoryOnly: true }),
  ]);
};

/** @stability unstable */
export const memberDirectories = Effect.fnUntraced(function* (definition: WorkspaceDefinition) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const matches = yield* fs.glob(filterFor(definition.patterns), { root: definition.directory });

  return [definition.directory, ...matches.map((name) => path.join(definition.directory, name))];
});

const contains = Effect.fnUntraced(function* (definition: WorkspaceDefinition, start: string) {
  const path = yield* Path.Path;

  const directories = Search.ancestorsOf(
    path,
    start,
    (directory) => directory === definition.directory
  );

  for (const directory of directories) {
    if (directory === definition.directory) {
      return true;
    }

    const file = yield* manifestIn(directory, definition.manager);

    if (Option.isNone(file)) {
      continue;
    }

    const relative = path.relative(definition.directory, directory).split(path.sep).join("/");

    if (PathFilter.excludes(filterFor(definition.patterns), relative, { directory: true })) {
      return false;
    }

    const basename = path.basename(file.value);

    if (basename === "deno.json" || basename === "deno.jsonc") {
      const value = yield* Document.readAs(
        file.value,
        Schema.Struct({ name: Schema.optionalKey(Schema.Unknown) })
      );

      return Schema.is(Schema.String)(value.name);
    }

    return true;
  }

  return false;
});

/** @stability unstable */
export const findDefinition = Effect.fnUntraced(function* (options: Search.FindOptions) {
  const path = yield* Path.Path;
  const { directory: start } = yield* Search.resolveStart(options);

  if (start.split(path.sep).includes("node_modules")) {
    return Option.none<WorkspaceDefinition>();
  }

  for (const directory of Search.ancestorsOf(path, start, () => false)) {
    for (const [name, source] of Record.toEntries(sources)) {
      const file = path.join(directory, name);

      if (!(yield* Search.isFile(file))) {
        continue;
      }

      const value = yield* Document.readAs(file, definitionFields);
      const patterns = patternsOf(source, value);

      if (patterns !== undefined) {
        const manager =
          source === "Npm"
            ? yield* packageManager(
                directory,
                Option.getOrUndefined(
                  Option.liftPredicate(value.packageManager, Schema.is(Schema.String))
                )
              )
            : source;

        const definition: WorkspaceDefinition = { directory, file, manager, patterns };

        if (yield* contains(definition, start)) {
          return Option.some(definition);
        }
      }
    }
  }

  return Option.none<WorkspaceDefinition>();
});
