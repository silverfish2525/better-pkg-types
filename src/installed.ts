import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import * as Json from "./_json";
import * as Search from "./_search";
import type { FoundPath } from "./_types";
import * as Document from "./document";
import { ImportTarget } from "./package-json";

const NAME_RE = /^(?<name>(?:@[\w~-][\w.~-]*\/)?[\w~-][\w.~-]*)(?:\/(?<subpath>.+))?$/u;

/** The directory of a package, found as Node.js does: in each `node_modules` above the start. */
const findDirectory = Effect.fnUntraced(function* (name: string, options: Search.FindOptions) {
  const path = yield* Path.Path;
  const { directory: start } = yield* Search.resolveStart(options);

  const manifests = Search.ancestorsOf(path, start, () => false)
    .filter((directory) => path.basename(directory) !== "node_modules")
    .map((directory) => path.join(directory, "node_modules", name));

  return yield* Effect.findFirst(manifests, (directory) =>
    Search.findFileIn(directory, "package.json").pipe(Effect.map(Option.isSome))
  );
});

/**
 * Finds the `package.json` of an installed package by its name, such as `"effect"`. Read it with
 * `readPackageAs`.
 *
 * @group find
 * @stability unstable
 */
export const findInstalledPackage = Effect.fn("findInstalledPackage")(function* (
  name: string,
  options: Search.FindOptions = {}
) {
  const path = yield* Path.Path;
  const groups = NAME_RE.exec(name)?.groups;

  if (groups?.["name"] !== name) {
    return Option.none<FoundPath<"package.json">>();
  }

  const maybeDirectory = yield* findDirectory(name, options);

  return Option.map(
    maybeDirectory,
    (directory): FoundPath<"package.json"> => `${directory}${path.sep}package.json`
  );
});

const conditions = new Set(["default", "node", "require", "types"]);

/** The first target that a condition allows. `none` when nothing matches or the path is blocked. */
const pickTarget = (target: ImportTarget): Option.Option<string> => {
  if (target === null || Predicate.isString(target)) {
    return Option.fromNullOr(target);
  }

  const targets = Json.isJsonArray(target)
    ? target
    : Record.toEntries(target).flatMap(([key, value]) => (conditions.has(key) ? [value] : []));

  return Option.firstSomeOf(targets.map(pickTarget));
};

const validSegments = (text: string): boolean => {
  const decoded = Result.try(() => decodeURIComponent(text));

  return (
    Result.isSuccess(decoded) &&
    !/(?:^|[/\\])(?:\.{1,2}|node_modules)(?:[/\\]|$)/iu.test(decoded.success)
  );
};

const validTarget = (file: string): boolean =>
  file.startsWith("./") && validSegments(file.slice(2));

/** What the `exports` field says about a path such as `./base.json`. */
const pickExport = (exported: ImportTarget, subpath: string): Option.Option<string> => {
  const entries = Json.isJsonObject(exported) ? Record.toEntries(exported) : [];

  if (!entries.some(([key]) => key.startsWith("."))) {
    return subpath === "." ? Option.filter(pickTarget(exported), validTarget) : Option.none();
  }

  const matches = entries.flatMap(([key, target]) => {
    const [start = "", end] = key.split("*");

    if (end === undefined) {
      return key === subpath
        ? [{ size: key.length, length: Number.MAX_SAFE_INTEGER, matched: "", target }]
        : [];
    }

    return subpath.startsWith(start) &&
      subpath.endsWith(end) &&
      subpath.length >= start.length + end.length
      ? [
          {
            size: key.length,
            length: start.length,
            matched: subpath.slice(start.length, subpath.length - end.length),
            target,
          },
        ]
      : [];
  });

  return Array.last(
    Array.sort(
      matches,
      Order.combine(
        Order.mapInput(Order.Number, ({ length }: { length: number; size: number }) => length),
        Order.mapInput(Order.Number, ({ size }) => size)
      )
    )
  ).pipe(
    Option.filter(({ matched }) => validSegments(matched)),
    Option.flatMap(({ matched, target }) =>
      pickTarget(target).pipe(
        Option.filter(validTarget),
        Option.map((file) => file.replaceAll("*", () => matched))
      )
    ),
    Option.filter(validTarget)
  );
};

const Manifest = Schema.Struct({
  exports: Schema.optionalKey(ImportTarget),
  tsconfig: Schema.optionalKey(Schema.String),
});

/**
 * Finds the config that `extends` names in a package, such as `"@tsconfig/node26/tsconfig.json"`,
 * by the rules of TypeScript.
 *
 * @stability unstable
 */
export const findInstalledConfig = Effect.fnUntraced(function* (
  specifier: string,
  options: Search.FindOptions
) {
  const path = yield* Path.Path;
  const { name: packageName = "", subpath } = NAME_RE.exec(specifier)?.groups ?? {};
  const maybeDirectory = yield* findDirectory(packageName, options);

  if (Option.isNone(maybeDirectory)) {
    return Option.none<string>();
  }

  const directory = maybeDirectory.value;
  const manifest = yield* Document.readAs(path.join(directory, "package.json"), Manifest);

  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(directory);

  const inside = (base: string, file: string) => {
    const relative = path.relative(base, file);

    return !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`);
  };

  const find = Effect.fnUntraced(function* (name: string) {
    const file = path.resolve(directory, name);

    if (!inside(directory, file) || !(yield* Search.isFile(file))) {
      return false;
    }

    const target = yield* fs.realPath(file);

    return inside(root, target);
  });

  if (manifest.exports !== undefined) {
    const maybeTarget = pickExport(manifest.exports, subpath === undefined ? "." : `./${subpath}`);

    if (Option.isNone(maybeTarget) || !(yield* find(maybeTarget.value))) {
      return Option.none<string>();
    }

    return Option.some(path.join(directory, maybeTarget.value));
  }

  const entry = subpath ?? manifest.tsconfig;
  const names: string[] = [];

  if (entry !== undefined) {
    if (subpath !== undefined || entry.endsWith(".json")) {
      names.push(entry);
    }

    names.push(`${entry}.json`, `${entry}/tsconfig.json`);
  }

  if (subpath === undefined) {
    names.push("tsconfig.json");
  }

  const match = yield* Effect.findFirst(names, find);

  return Option.map(match, (name) => path.resolve(directory, name));
});
