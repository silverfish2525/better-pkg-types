import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";

import * as Json from "./_json";
import * as Search from "./_search";
import * as Document from "./document";
import * as Errors from "./errors";
import * as Installed from "./installed";
import { TsconfigJson } from "./tsconfig-json";

/**
 * A `tsconfig.json` together with every config that it extends.
 *
 * @group tsconfig.json
 */
export interface ResolvedTsconfig {
  /** Every file that was read, from the most general to the `tsconfig.json` itself. */
  readonly files: readonly string[];
  readonly path: string;
  /** The result, without `extends`. Every path is absolute. */
  readonly value: TsconfigJson;
}

/** One config, with paths that no longer depend on the directory of its file. */
interface Layer {
  /** The directory that `paths` starts from when there is no `baseUrl`. */
  readonly pathsFrom: string;
  readonly value: TsconfigJson;
}

type ResolveError =
  | Errors.CircularExtends
  | Errors.FileNotFound
  | Errors.InvalidContent
  | Errors.InvalidSyntax
  | PlatformError.BadArgument
  | PlatformError.PlatformError;

const pathOptions = [
  "baseUrl",
  "declarationDir",
  "generateCpuProfile",
  "generateTrace",
  "outDir",
  "outFile",
  "rootDir",
  "tsBuildInfoFile",
] as const;

// oxlint-disable-next-line eslint/no-template-curly-in-string -- TypeScript defines this text.
const CONFIG_DIR = "${configDir}";

const findExtended = Effect.fnUntraced(function* (specifier: string, file: string) {
  const path = yield* Path.Path;
  const directory = path.dirname(file);

  if (!path.isAbsolute(specifier) && !/^\.\.?(?:[/\\]|$)/u.test(specifier)) {
    return yield* Installed.findInstalledConfig(specifier, { from: directory });
  }

  const target = path.resolve(directory, specifier);

  const files = yield* Effect.all(
    Array.map([target, `${target}.json`], (candidate) =>
      Search.findFileIn(path.dirname(candidate), path.basename(candidate))
    ),
    { concurrency: 1 }
  );

  return Option.firstSomeOf(files);
});

/** Changes the fields that are there. The result has the type of the input. */
const mapFields = <Value extends object, const Key extends keyof Value>(
  value: Value,
  keys: readonly Key[],
  change: (field: NonNullable<Value[Key]>) => Value[Key]
): Value => {
  let result = value;

  for (const key of keys) {
    const field = value[key];

    if (Predicate.isNotNullish(field)) {
      if (result === value) {
        result = { ...value };
      }

      Record.assignProperty(result, key, change(field));
    }
  }

  return result;
};

/** Changes every path of a config except those in `paths`, which can start at `baseUrl`. */
const mapPaths = (value: TsconfigJson, toPath: (path: string) => string): TsconfigJson => {
  const toPaths = (paths: readonly string[]) => paths.map(toPath);

  return mapFields(
    mapFields(value, ["exclude", "files", "include"], toPaths),
    ["compilerOptions"],
    (options) =>
      mapFields(mapFields(options, pathOptions, toPath), ["rootDirs", "typeRoots"], toPaths)
  );
};

const mergeJsonObjects = (base: Json.JsonObject, own: Json.JsonObject): Json.JsonObject => ({
  ...base,
  ...own,
});

const mergeWatchOptions = (base: TsconfigJson, own: TsconfigJson) => {
  const inherited = base.watchOptions;
  const options = own.watchOptions;

  return Json.isJsonObject(inherited) && Json.isJsonObject(options)
    ? { watchOptions: mergeJsonObjects(inherited, options) }
    : {};
};

/** The rules of TypeScript: options are merged one by one, a list of files replaces the other. */
const merge = (base: Layer, own: Layer): Layer => {
  const { references: _references, typeAcquisition: _typeAcquisition, ...inherited } = base.value;

  return {
    pathsFrom: own.value.compilerOptions?.paths === undefined ? base.pathsFrom : own.pathsFrom,
    value: {
      ...inherited,
      ...own.value,
      ...mergeWatchOptions(base.value, own.value),
      compilerOptions: { ...base.value.compilerOptions, ...own.value.compilerOptions },
    },
  };
};

const readLayer: (
  file: string,
  above: readonly string[],
  layers: Map<string, Layer>
) => Effect.Effect<Layer, ResolveError, FileSystem.FileSystem | Path.Path> = Effect.fnUntraced(
  function* (file: string, above: readonly string[], layers: Map<string, Layer>) {
    const cached = layers.get(file);

    if (cached !== undefined) {
      return cached;
    }

    if (above.includes(file)) {
      return yield* Errors.CircularExtends.make({ paths: [...above, file] });
    }

    const path = yield* Path.Path;
    const directory = path.dirname(file);
    const document = yield* Document.read(file, TsconfigJson);
    const { extends: extended = [], ...value } = document.value;

    const own: Layer = {
      pathsFrom: directory,
      // `${configDir}` stands for the directory of the first config, so it is replaced at the end.
      value: mapPaths(value, (target) =>
        target.startsWith(CONFIG_DIR) ? target : path.resolve(directory, target)
      ),
    };

    const specifiers = Predicate.isString(extended) ? [extended] : extended;

    const bases = yield* Effect.all(
      Array.map(specifiers, (specifier) =>
        findExtended(specifier, file).pipe(
          Effect.flatMap(
            Effect.fromOption(() =>
              Errors.FileNotFound.make({ from: directory, names: [specifier] })
            )
          ),
          Effect.flatMap((base) => readLayer(base, [...above, file], layers))
        )
      ),
      { concurrency: 1 }
    );

    const [first, ...rest] = bases;

    if (first === undefined) {
      layers.set(file, own);

      return own;
    }

    let inherited = first;

    for (const base of rest) {
      inherited = merge(inherited, base);
    }

    const layer = merge(inherited, own);
    layers.set(file, layer);

    return layer;
  }
);

/**
 * Reads the nearest `tsconfig.json` and every config that it extends, and merges them by the rules
 * of TypeScript. It does not add default values.
 *
 * @group tsconfig.json
 * @stability unstable
 */
export const resolveTsconfig = Effect.fn("resolveTsconfig")(function* (
  options: Search.FindOptions = {}
) {
  const path = yield* Path.Path;
  const file = yield* Search.requireNearestFile(["tsconfig.json"], options);
  const layers = new Map<string, Layer>();
  const { pathsFrom, value } = yield* readLayer(file, [], layers);
  const directory = path.dirname(file);

  const toPath = (from: string) => (target: string) =>
    target.startsWith(CONFIG_DIR)
      ? path.join(directory, target.slice(CONFIG_DIR.length))
      : path.resolve(from, target);

  const absolute = mapFields(mapPaths(value, toPath(directory)), ["references"], (references) =>
    references.map((reference) => ({ ...reference, path: toPath(directory)(reference.path) }))
  );

  const resolved: ResolvedTsconfig = {
    files: [...layers.keys()],
    path: file,
    value: mapFields(absolute, ["compilerOptions"], (compilerOptions) =>
      mapFields(compilerOptions, ["paths"], (paths) =>
        Record.map(paths, (targets) => targets.map(toPath(compilerOptions.baseUrl ?? pathsFrom)))
      )
    ),
  };

  return resolved;
});
