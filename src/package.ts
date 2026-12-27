import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";

import * as Search from "./_search";
import type { FormatOf } from "./_types";
import * as Document from "./document";
import { PackageJson } from "./package-json";
import type { PackageJsonFields } from "./package-json";

const packageFiles = ["package.json", "package.json5", "package.yaml"] as const;

/** The documented fields. An unknown field cannot be required, because its type is not known. */
type Field = keyof typeof PackageJsonFields.Type;

export interface ReadPackageOptions<Required extends readonly Field[] = readonly Field[]>
  extends Search.FindOptions {
  /** Required fields. Single literal names in a tuple become non-optional. */
  readonly require?: Required;
}

/**
 * Reads the nearest package file and checks every documented field.
 *
 * @group package.json
 * @stability unstable
 */
export const readPackage = Effect.fn("readPackage")(function* <
  const Required extends readonly Field[] = readonly [],
>(options: ReadPackageOptions<Required> = {}) {
  const path = yield* Search.requireNearestFile(packageFiles, options);
  const document = yield* Document.read(path, PackageJson);

  return yield* Effect.fromResult(Document.requireFields(document, options.require));
});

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
export const writePackage = Effect.fn("writePackage")(function* (
  document: Document.Document<PackageJson>
) {
  return yield* Document.write(document, PackageJson);
});

/**
 * Reads the nearest package file, changes it and writes it back.
 *
 * @group package.json
 * @stability unstable
 */
export const updatePackage = Effect.fn("updatePackage")(function* (
  change: (value: PackageJson) => PackageJson,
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
): Document.Document<Value, FormatOf<Path>> => Document.make(path, value);
