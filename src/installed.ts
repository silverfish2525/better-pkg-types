import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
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

/** What the `exports` field says about a path such as `./base.json`. */
const pickExport = (exported: ImportTarget, subpath: string): Option.Option<string> => {
  const entries = Json.isJsonObject(exported) ? Record.toEntries(exported) : [];

  if (!entries.some(([key]) => key.startsWith("."))) {
    return subpath === "." ? pickTarget(exported) : Option.none();
  }

  const matches = entries.flatMap(([key, target]) => {
    const [start = "", end] = key.split("*");

    if (end === undefined) {
      return key === subpath ? [{ length: Number.MAX_SAFE_INTEGER, matched: "", target }] : [];
    }

    return subpath.startsWith(start) &&
      subpath.endsWith(end) &&
      subpath.length >= start.length + end.length
      ? [
          {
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
      Order.mapInput(Order.Number, ({ length }: { length: number }) => length)
    )
  ).pipe(
    Option.flatMap(({ matched, target }) =>
      Option.map(pickTarget(target), (file) => file.replaceAll("*", () => matched))
    )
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
  const { name = "", subpath } = NAME_RE.exec(specifier)?.groups ?? {};
  const maybeDirectory = yield* findDirectory(name, options);

  if (Option.isNone(maybeDirectory)) {
    return Option.none<string>();
  }

  const directory = maybeDirectory.value;
  const manifest = yield* Document.readAs(path.join(directory, "package.json"), Manifest);

  if (manifest.exports !== undefined) {
    const maybeTarget = pickExport(manifest.exports, subpath === undefined ? "." : `./${subpath}`);

    return Option.map(maybeTarget, (target) => path.join(directory, target));
  }

  const names =
    subpath === undefined
      ? [manifest.tsconfig ?? "tsconfig.json"]
      : [subpath, `${subpath}.json`, `${subpath}/tsconfig.json`];

  const files = yield* Effect.all(
    Array.map(names, (file) => Search.findFileIn(directory, file)),
    { concurrency: 1 }
  );

  return Option.firstSomeOf(files);
});
