import * as Effect from "effect/Effect";
import type * as Schema from "effect/Schema";

import * as Search from "./_search";
import type { CheckedTsconfig, RequiredFields } from "./_types";
import * as Document from "./document";
import type { DocumentFormat } from "./errors";
import { TsconfigJson } from "./tsconfig-json";
import type { TsconfigFields } from "./tsconfig-json";

const tsconfigFiles = ["tsconfig.json"] as const;

/** The documented fields. An unknown field cannot be required, because its type is not known. */
type Field = keyof typeof TsconfigFields.Type;

export interface ReadTsconfigOptions extends Search.FindOptions {
  /** Required fields. Single literal names in a required tuple become non-optional. */
  readonly require?: readonly Field[];
}

const readTsconfigWith = Effect.fn("readTsconfig")(function* <
  const Options extends ReadTsconfigOptions,
>(options: Options) {
  const path = yield* Search.requireNearestFile(tsconfigFiles, options);
  const document = yield* Document.read(path, TsconfigJson);

  return yield* Effect.fromResult(
    Document.requireFields<TsconfigJson, RequiredFields<Options>, "Json" | "Jsonc">(
      { ...document, format: document.format === "Json" ? "Json" : "Jsonc" },
      options.require ?? []
    )
  );
});

/**
 * Reads the nearest `tsconfig.json` and checks every documented field.
 *
 * @group tsconfig.json
 * @stability unstable
 */
export function readTsconfig<const Options extends ReadTsconfigOptions>(
  options: Options
): ReturnType<typeof readTsconfigWith<Options>>;
export function readTsconfig(
  options?: ReadTsconfigOptions
): ReturnType<typeof readTsconfigWith<ReadTsconfigOptions>>;
export function readTsconfig(
  options: ReadTsconfigOptions = {}
): ReturnType<typeof readTsconfigWith<ReadTsconfigOptions>> {
  return readTsconfigWith(options);
}

/**
 * Reads the nearest `tsconfig.json` with your own schema. Use it for a file you do not control: only the
 * fields in the schema have to be right.
 *
 * @group tsconfig.json
 * @stability unstable
 */
export const readTsconfigAs = Effect.fn("readTsconfigAs")(function* <S extends Schema.Constraint>(
  schema: S,
  options: Search.FindOptions = {}
) {
  const path = yield* Search.requireNearestFile(tsconfigFiles, options);

  return yield* Document.readAs(path, schema);
});

/**
 * Writes a `tsconfig.json`. Everything that did not change keeps its text: comments, key order, indentation
 * and line endings.
 *
 * @group tsconfig.json
 * @stability unstable
 */
export const writeTsconfig = Effect.fn("writeTsconfig")(function* <
  const Value extends TsconfigJson,
  const Format extends DocumentFormat,
>(document: Document.Document<Value & CheckedTsconfig<NoInfer<Value>>, Format>) {
  return yield* Document.write<TsconfigJson, Value, Format>(document, TsconfigJson);
});

/**
 * Reads the nearest `tsconfig.json`, changes it and writes it back.
 *
 * @group tsconfig.json
 * @stability unstable
 */
export const updateTsconfig = Effect.fn("updateTsconfig")(function* <
  const Value extends TsconfigJson,
>(
  change: (value: TsconfigJson) => Value & CheckedTsconfig<NoInfer<Value>>,
  options: Search.FindOptions = {}
) {
  const document = yield* readTsconfig(options);

  const value: Value = change(document.value);

  return yield* Document.write({ ...document, value }, TsconfigJson);
});

/**
 * A document for a new `tsconfig.json`. Write it with `writeTsconfig`.
 *
 * @group tsconfig.json
 */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- The path and value have no natural data-last order.
export const makeTsconfig = <const Path extends string, const Value extends TsconfigJson>(
  path: Path,
  value: Value & CheckedTsconfig<NoInfer<Value>>
): Document.NewDocument<Path, Value> => Document.make(path, value);
