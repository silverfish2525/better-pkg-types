import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";

import type { FoundPath } from "./_types";
import * as Errors from "./errors";

/** Where a search starts. */
export interface FindOptions {
  /** A directory or a file, as a path or a `file:` URL. The current directory by default. */
  readonly from?: string | URL;
}

/** @stability unstable */
export const isFile = Effect.fnUntraced(function* (path: string) {
  const fileSystem = yield* FileSystem.FileSystem;

  return yield* fileSystem.stat(path).pipe(
    Effect.map((info) => info.type === "File"),
    Effect.catchReasons("PlatformError", {
      // A part of the path is a file, such as `.git` in `.git/config`.
      BadResource: () => Effect.succeed(false),
      NotFound: () => Effect.succeed(false),
    })
  );
});

/**
 * The file with this name in the directory, if it exists.
 *
 * @stability unstable
 */
export const findFileIn = Effect.fnUntraced(function* (directory: string, name: string) {
  const path = yield* Path.Path;
  const file = path.join(directory, name);

  return (yield* isFile(file)) ? Option.some(file) : Option.none();
});

/**
 * The directory and every directory above it, nearest first, up to the last one that is wanted.
 *
 * @stability unstable
 */
export const ancestorsOf = (
  path: Path.Path,
  directory: string,
  isLast: (directory: string) => boolean
): readonly string[] =>
  Array.unfold(Option.some(directory), (maybeCurrent) =>
    Option.map(maybeCurrent, (current) => [
      current,
      Option.liftPredicate(
        path.dirname(current),
        (parent) => parent !== current && !isLast(current)
      ),
    ])
  );

/**
 * The absolute start directory, and the start itself when it is a file.
 *
 * @stability unstable
 */
export const resolveStart = Effect.fnUntraced(function* ({ from = "." }: FindOptions) {
  const path = yield* Path.Path;
  const startPath = Predicate.isString(from) ? from : yield* path.fromFileUrl(from);
  const start = path.resolve(startPath);

  return (yield* isFile(start))
    ? { directory: path.dirname(start), maybeFile: Option.some(start) }
    : { directory: start, maybeFile: Option.none() };
});

/** @stability unstable */
export const candidatesFrom = Effect.fnUntraced(function* <const Name extends string>(
  names: readonly Name[],
  options: FindOptions
) {
  const path = yield* Path.Path;
  const { directory: start, maybeFile } = yield* resolveStart(options);

  /** `path.join` gives a `string`, so this checks what `FoundPath` says about the end. */
  const isNamed = (file: string): file is FoundPath<Name> =>
    names.some(
      (name) => name === "." || name === ".." || /[/\\]/u.test(name) || file.endsWith(name)
    );

  return {
    /** A package never looks above the `node_modules` directory that it is installed in. */
    directories: ancestorsOf(
      path,
      start,
      (directory) => path.basename(directory) === "node_modules"
    ),
    /** The start itself, when the caller already points at the file. */
    self: Array.filter(
      Array.fromOption(maybeFile).filter((file) =>
        names.some((name) => name === path.basename(file))
      ),
      isNamed
    ),
    toPaths: (directory: string) =>
      Array.filter(
        names.map((name) => path.join(directory, name)),
        isNamed
      ),
  };
});

/**
 * Finds the nearest file with one of these names, in the start directory or above it. When a
 * directory has more than one, the first name wins. A start that is itself such a file wins over
 * both.
 *
 * @group find
 * @stability unstable
 */
export const findNearestFile = Effect.fn("findNearestFile")(function* <const Name extends string>(
  names: readonly Name[],
  options: FindOptions = {}
) {
  const { directories, self, toPaths } = yield* candidatesFrom(names, options);

  return yield* Effect.findFirst([...self, ...directories.flatMap(toPaths)], isFile);
});

/**
 * The nearest file, or a `FileNotFound` failure.
 *
 * @stability unstable
 */
export const requireNearestFile = Effect.fnUntraced(function* <const Name extends string>(
  names: readonly Name[],
  options: FindOptions
) {
  const maybePath = yield* findNearestFile(names, options);

  return yield* Effect.fromOption(maybePath, () =>
    Errors.FileNotFound.make({ from: String(options.from ?? "."), names })
  );
});
