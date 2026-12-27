import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Result from "effect/Result";

import { applyDataLast } from "./_data-last";
import type { DataLastArguments } from "./_data-last";
import * as File from "./_file";
import * as GitConfigText from "./_git-config-text";
import * as Search from "./_search";
import type { GitKeyResult } from "./_types";
import * as Errors from "./errors";
import * as Find from "./find";

/**
 * One line of a git config. A name without `=` has the value `true`.
 *
 * @group git config
 */
export interface GitConfigEntry {
  /** Such as `core.bare` or `remote.origin.url`. The section and the name are in lower case. */
  readonly key: string;
  readonly value: string | true;
}

/**
 * A git config with its text. A key can have more than one value, so this is a list, in the order of
 * the file.
 *
 * @group git config
 */
export interface GitConfig {
  readonly entries: readonly GitConfigEntry[];
  readonly path: string;
  readonly source: string;
  readonly text: string;
}

const KEY_RE =
  /^(?<section>[\dA-Za-z-]+)(?<subsection>\.[^\n\0]*)?\.(?<name>[A-Za-z][\dA-Za-z-]*)$/u;

/** Section and name do not depend on letter case, but a subsection does. */
const parseKey = (key: string) =>
  Option.fromNullishOr(KEY_RE.exec(key)?.groups).pipe(
    Option.map(({ name = "", section = "", subsection = "" }) => ({
      name: name.toLowerCase(),
      section: section.toLowerCase() + subsection,
    })),
    Result.fromOption(() => Errors.InvalidGitKey.make({ key }))
  );

const invalidSyntax = (path: string) => (line: number) =>
  Errors.InvalidSyntax.make({ format: "GitConfig", path, reason: `Wrong syntax at line ${line}` });

const keyOf = ({ name, section }: { readonly name: string; readonly section: string }): string =>
  section === "" ? name : `${section}.${name}`;

/**
 * Parses the text of a git config by the rules of git. `path` is for the error message.
 *
 * @group git config
 */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- A single argument already parses the supplied text.
export const parseGitConfig = (
  text: string,
  path = "config"
): Result.Result<GitConfig, Errors.InvalidSyntax> =>
  Result.mapBoth(GitConfigText.parseText(text), {
    onFailure: invalidSyntax(path),
    onSuccess: ({ entries }) => ({
      entries: entries.map((entry) => ({ key: keyOf(entry), value: entry.value })),
      path,
      source: text,
      text,
    }),
  });

const lookupValues = (
  config: GitConfig,
  key: string
): Result.Result<readonly (string | true)[], Errors.InvalidGitKey> =>
  Result.map(parseKey(key), (parsed) =>
    config.entries.filter((entry) => entry.key === keyOf(parsed)).map(({ value }) => value)
  );

const lookupValue = (
  config: GitConfig,
  key: string
): Result.Result<Option.Option<string | true>, Errors.InvalidGitKey> =>
  Result.map(lookupValues(config, key), Array.last);

/**
 * All values of a key, in the order of the file. A key without a value gives an empty list.
 *
 * @group git config
 */
export function getGitConfigValues<const Key extends string>(
  key: Key
): (config: GitConfig) => GitKeyResult<Key, readonly (string | true)[]>;
export function getGitConfigValues<const Key extends string>(
  config: GitConfig,
  key: Key
): GitKeyResult<Key, readonly (string | true)[]>;
export function getGitConfigValues(
  ...args: DataLastArguments<GitConfig, [key: string]>
):
  | Result.Result<readonly (string | true)[], Errors.InvalidGitKey>
  | ((config: GitConfig) => Result.Result<readonly (string | true)[], Errors.InvalidGitKey>) {
  return applyDataLast(args, 1, lookupValues);
}

/**
 * The value that git uses for a key: the last one.
 *
 * @group git config
 */
export function getGitConfigValue<const Key extends string>(
  key: Key
): (config: GitConfig) => GitKeyResult<Key, Option.Option<string | true>>;
export function getGitConfigValue<const Key extends string>(
  config: GitConfig,
  key: Key
): GitKeyResult<Key, Option.Option<string | true>>;
export function getGitConfigValue(
  ...args: DataLastArguments<GitConfig, [key: string]>
):
  | Result.Result<Option.Option<string | true>, Errors.InvalidGitKey>
  | ((config: GitConfig) => Result.Result<Option.Option<string | true>, Errors.InvalidGitKey>) {
  return applyDataLast(args, 1, lookupValue);
}

const replaceValues = (
  config: GitConfig,
  key: string,
  values: readonly string[]
): Result.Result<GitConfig, Errors.InvalidGitKey | Errors.InvalidSyntax | Errors.UnsafeWrite> =>
  Result.gen(function* () {
    const { path, text } = config;
    const parsed = yield* parseKey(key);

    if (values.some((value) => value.includes("\0"))) {
      return yield* Result.fail(Errors.UnsafeWrite.make({ path }));
    }

    const layout = yield* Result.mapError(GitConfigText.parseText(text), invalidSyntax(path));

    const changed = yield* parseGitConfig(
      GitConfigText.setValues(text, layout, { ...parsed, values }),
      path
    );

    const written = changed.entries.filter((entry) => entry.key === keyOf(parsed));

    return yield* Array.makeEquivalence<string | true>((left, right) => left === right)(
      written.map(({ value }) => value),
      values
    )
      ? Result.succeed({ ...changed, source: config.source })
      : Result.fail(Errors.UnsafeWrite.make({ path }));
  });

/**
 * Gives a key exactly these values, and leaves the other lines as they are. An empty list removes
 * the key. Write the result with `writeGitConfig`.
 *
 * @group git config
 */
export function setGitConfigValues<const Key extends string>(
  key: Key,
  values: readonly string[]
): (config: GitConfig) => GitKeyResult<Key, GitConfig, Errors.InvalidSyntax | Errors.UnsafeWrite>;
export function setGitConfigValues<const Key extends string>(
  config: GitConfig,
  key: Key,
  values: readonly string[]
): GitKeyResult<Key, GitConfig, Errors.InvalidSyntax | Errors.UnsafeWrite>;
export function setGitConfigValues(
  ...args: DataLastArguments<GitConfig, [key: string, values: readonly string[]]>
):
  | Result.Result<GitConfig, Errors.InvalidGitKey | Errors.InvalidSyntax | Errors.UnsafeWrite>
  | ((
      config: GitConfig
    ) => Result.Result<
      GitConfig,
      Errors.InvalidGitKey | Errors.InvalidSyntax | Errors.UnsafeWrite
    >) {
  return applyDataLast(args, 2, replaceValues);
}

const readTrimmed = Effect.fnUntraced(function* (path: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(path);

  return text.trim();
});

/**
 * Finds the git config of the repository around the start. In a worktree and in a submodule `.git`
 * is a file that names the real directory, and this follows it.
 *
 * @group git config
 * @stability unstable
 */
export const findGitConfig = Effect.fn("findGitConfig")(function* (
  options: Search.FindOptions = {}
) {
  const path = yield* Path.Path;
  const maybeFile = yield* Find.findNearestFile([".git/config", ".git"], options);

  if (Option.isNone(maybeFile) || path.basename(maybeFile.value) === "config") {
    return maybeFile;
  }

  const link = yield* readTrimmed(maybeFile.value);

  const gitDirectory = path.resolve(
    path.dirname(maybeFile.value),
    link.replace(/^gitdir:\s*/u, "")
  );

  const maybeCommon = yield* Search.findFileIn(gitDirectory, "commondir");

  if (Option.isNone(maybeCommon)) {
    return yield* Search.findFileIn(gitDirectory, "config");
  }

  const common = yield* readTrimmed(maybeCommon.value);
  const directory = path.resolve(gitDirectory, common);

  return yield* Search.findFileIn(directory, "config");
});

/**
 * Reads the git config of the repository around the start.
 *
 * @group git config
 * @stability unstable
 */
export const readGitConfig = Effect.fn("readGitConfig")(function* (
  options: Search.FindOptions = {}
) {
  const maybePath = yield* findGitConfig(options);

  const path = yield* Effect.fromOption(maybePath, () =>
    Errors.FileNotFound.make({ from: String(options.from ?? "."), names: [".git"] })
  );

  const text = yield* File.readText(path);

  return yield* Effect.fromResult(parseGitConfig(text, path));
});

/**
 * Writes a git config.
 *
 * @group git config
 * @stability unstable
 */
export const writeGitConfig = Effect.fn("writeGitConfig")(function* (config: GitConfig) {
  yield* File.save(config.path, config.source, config.text);

  return { ...config, source: config.text };
});
