import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { findDefinition } from "./_workspace-definition";
import { buildGraph } from "./_workspace-graph";
import { readPackages } from "./_workspace-packages";
import * as Find from "./find";

const lockfiles = [
  "pnpm-lock.yaml",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "deno.lock",
] as const;

const workspaceFiles = [
  "pnpm-workspace.yaml",
  "lerna.json",
  "turbo.json",
  "rush.json",
  "deno.json",
  "deno.jsonc",
] as const;

/** What showed that a directory is the workspace root. */
export type WorkspaceMarker = "WorkspaceFile" | "Git" | "Lockfile" | "PackageFile";

export interface Workspace {
  readonly directory: string;
  readonly marker: WorkspaceMarker;
}

/**
 * Finds the nearest lockfile.
 *
 * @group workspace
 * @stability unstable
 */
export const findLockfile = Effect.fn("findLockfile")(function* (options: Find.FindOptions = {}) {
  return yield* Find.findNearestFile(lockfiles, options);
});

/**
 * Finds a workspace by its workspace file, git metadata, lockfile or package file.
 *
 * @group workspace
 * @stability unstable
 */
export const findWorkspace = Effect.fn("findWorkspace")(function* (options: Find.FindOptions = {}) {
  const path = yield* Path.Path;
  const maybeWorkspace = yield* Find.findFurthestFile(workspaceFiles, options);

  if (Option.isSome(maybeWorkspace)) {
    return Option.some<Workspace>({
      directory: path.dirname(maybeWorkspace.value),
      marker: "WorkspaceFile",
    });
  }

  const maybeGit = yield* Find.findNearestFile([".git/config", ".git"], options);

  if (Option.isSome(maybeGit)) {
    const directory = path.dirname(maybeGit.value);

    return Option.some<Workspace>({
      directory: path.basename(maybeGit.value) === "config" ? path.dirname(directory) : directory,
      marker: "Git",
    });
  }

  const maybeLockfile = yield* Find.findFurthestFile(lockfiles, options);

  if (Option.isSome(maybeLockfile)) {
    return Option.some<Workspace>({
      directory: path.dirname(maybeLockfile.value),
      marker: "Lockfile",
    });
  }

  const maybePackage = yield* Find.findFurthestFile(
    ["package.json", "package.json5", "package.yaml"],
    options
  );

  return Option.map(maybePackage, (file): Workspace => ({
    directory: path.dirname(file),
    marker: "PackageFile",
  }));
});

/**
 * Reads the nearest workspace definition that contains the start directory.
 *
 * @group workspace
 * @stability unstable
 */
export const readWorkspace = Effect.fn("readWorkspace")(function* (options: Find.FindOptions = {}) {
  const definition = yield* findDefinition(options);

  return definition;
});

/**
 * Reads the workspace packages with the root package first, then by path.
 *
 * @group workspace
 * @stability unstable
 */
export const readWorkspacePackages = Effect.fn("readWorkspacePackages")(function* (
  options: Find.FindOptions = {}
) {
  const packages = yield* readPackages(options);

  return packages;
});

/**
 * Reads links from the four dependency lists. A declared name that matches a workspace
 * package makes a link regardless of the range. A `workspace:` alias or relative path
 * selects its target instead. An `npm:` alias uses the declared name.
 *
 * @group workspace
 * @stability unstable
 */
export const readWorkspaceGraph = Effect.fn("readWorkspaceGraph")(function* (
  options: Find.FindOptions = {}
) {
  const packages = yield* readPackages(options);

  return yield* buildGraph(packages);
});
