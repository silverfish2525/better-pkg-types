import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import type { FindOptions } from "./_search";
import {
  definitionNames,
  findDefinition,
  manifestIn,
  memberDirectories,
} from "./_workspace-definition";
import * as Document from "./document";
import { FileNotFound } from "./errors";

export const dependencyFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

const manifest = Schema.Struct({
  name: Schema.optionalKey(Schema.Unknown),
  version: Schema.optionalKey(Schema.Unknown),
  dependencies: Schema.optionalKey(Schema.Unknown),
  devDependencies: Schema.optionalKey(Schema.Unknown),
  optionalDependencies: Schema.optionalKey(Schema.Unknown),
  peerDependencies: Schema.optionalKey(Schema.Unknown),
});

const dependencyMap = Schema.is(Schema.Record(Schema.String, Schema.Unknown));

/** A package inside a workspace and the dependency lists in its manifest. */
export interface WorkspacePackage {
  readonly directory: string;
  readonly path: string;
  readonly name: Option.Option<string>;
  readonly version: Option.Option<string>;
  readonly dependencies: Readonly<
    Partial<Record<(typeof dependencyFields)[number], Readonly<Record<string, string>>>>
  >;
}

const readManifest = Effect.fnUntraced(function* (directory: string, file: string) {
  const value = yield* Document.readAs(file, manifest);

  const dependencies = Record.fromEntries(
    dependencyFields.flatMap(
      (
        field
      ): readonly (readonly [
        (typeof dependencyFields)[number],
        Readonly<Record<string, string>>,
      ])[] => {
        const list = value[field];

        return dependencyMap(list)
          ? [[field, Record.filter(list, Predicate.isString)] as const]
          : [];
      }
    )
  );

  return {
    directory,
    path: file,
    name: Option.liftPredicate(value.name, Predicate.isString),
    version: Option.liftPredicate(value.version, Predicate.isString),
    dependencies,
  };
});

/** @stability unstable */
export const readPackages = Effect.fnUntraced(function* (options: FindOptions) {
  const path = yield* Path.Path;
  const found = yield* findDefinition(options);

  const definition = yield* Effect.fromOption(found, () =>
    FileNotFound.make({ from: String(options.from ?? "."), names: definitionNames })
  );

  const directories = yield* memberDirectories(definition);
  const packages: WorkspacePackage[] = [];

  for (const directory of directories) {
    const file = yield* manifestIn(directory, definition.manager);

    if (Option.isSome(file)) {
      const pkg = yield* readManifest(directory, file.value);
      const basename = path.basename(pkg.path);

      if ((basename !== "deno.json" && basename !== "deno.jsonc") || Option.isSome(pkg.name)) {
        packages.push(pkg);
      }
    }
  }

  return packages.toSorted(
    (left, right) =>
      Order.Number(
        Number(right.directory === definition.directory),
        Number(left.directory === definition.directory)
      ) || Order.String(left.path, right.path)
  );
});
