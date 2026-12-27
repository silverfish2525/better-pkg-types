import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";

import * as Search from "./_search";
import type { RequiredFields } from "./_types";
import * as Document from "./document";
import type { DocumentFormat } from "./errors";
import { PackageJson } from "./package-json";
import type { PackageJsonFields } from "./package-json";

const packageFiles = ["package.json", "package.json5", "package.yaml"] as const;

/** The documented fields. An unknown field cannot be required, because its type is not known. */
type Field = keyof typeof PackageJsonFields.Type;

export interface ReadPackageOptions extends Search.FindOptions {
  /** Required fields. Single literal names in a required tuple become non-optional. */
  readonly require?: readonly Field[];
}

const readPackageWith = Effect.fn("readPackage")(function* <
  const Options extends ReadPackageOptions,
>(options: Options) {
  const path = yield* Search.requireNearestFile(packageFiles, options);
  const document = yield* Document.read(path, PackageJson);

  return yield* Effect.fromResult(
    Document.requireFields<PackageJson, RequiredFields<Options>, DocumentFormat>(
      document,
      options.require ?? []
    )
  );
});

/**
 * Reads the nearest package file and checks every documented field.
 *
 * @group package.json
 * @stability unstable
 */
export function readPackage<const Options extends ReadPackageOptions>(
  options: Options
): ReturnType<typeof readPackageWith<Options>>;
export function readPackage(
  options?: ReadPackageOptions
): ReturnType<typeof readPackageWith<ReadPackageOptions>>;
export function readPackage(
  options: ReadPackageOptions = {}
): ReturnType<typeof readPackageWith<ReadPackageOptions>> {
  return readPackageWith(options);
}

/**
 * Reads the nearest package file with your own schema. Use it for a file you do not control: only the
 * fields in the schema have to be right.
 *
 * @group package.json
 * @stability unstable
 */
export const readPackageAs = Effect.fn("readPackageAs")(function* <S extends Schema.Constraint>(
  schema: S,
  options: Search.FindOptions = {}
) {
  const path = yield* Search.requireNearestFile(packageFiles, options);

  return yield* Document.readAs(path, schema);
});

/**
 * Writes a package file. Everything that did not change keeps its text: comments, key order, indentation
 * and line endings.
 *
 * @group package.json
 * @stability unstable
 */
export const writePackage = Effect.fn("writePackage")(function* <
  Value extends PackageJson,
  Format extends DocumentFormat,
>(document: Document.Document<Value, Format>) {
  return yield* Document.write(document, PackageJson);
});

/**
 * Reads the nearest package file, changes it and writes it back.
 *
 * @group package.json
 * @stability unstable
 */
export const updatePackage = Effect.fn("updatePackage")(function* <const Value extends PackageJson>(
  change: (value: PackageJson) => Value,
  options: Search.FindOptions = {}
) {
  const document = yield* readPackage(options);

  return yield* writePackage({ ...document, value: change(document.value) });
});

/**
 * A document for a new package file. Write it with `writePackage`.
 *
 * @group package.json
 */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- The path and value have no natural data-last order.
export const makePackage = <const Path extends string, const Value extends PackageJson>(
  path: Path,
  value: Value
): Document.NewDocument<Path, Value> => Document.make(path, value);
