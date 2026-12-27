import * as Effect from "effect/Effect";
import * as Json5 from "effect/encoding/Json5";
import * as Jsonc from "effect/encoding/Jsonc";
import * as Yaml from "effect/encoding/Yaml";
import * as Equal from "effect/Equal";
import * as FileSystem from "effect/FileSystem";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import * as EditJson from "./_edit-json";
import * as EditYaml from "./_edit-yaml";
import * as Json from "./_json";
import type { FormatOf, WithRequired } from "./_types";
import * as Errors from "./errors";

/**
 * A file and its checked content. Change `value` and write the document: the rest of the text,
 * comments too, stays as it is.
 *
 * @group documents
 */
export interface Document<Value, Format extends Errors.DocumentFormat = Errors.DocumentFormat> {
  readonly format: Format;
  readonly path: string;
  /** The text of the file as it was read, or `""` for a new file. */
  readonly text: string;
  readonly value: Value;
}

const JsonText = Schema.fromJsonString(Schema.Json);

const isYaml = (path: string): boolean => /\.ya?ml$/u.test(path);

const formatOf = (path: string, text: string): Errors.DocumentFormat => {
  if (path.endsWith(".json5")) {
    return "Json5";
  }

  if (isYaml(path)) {
    return "Yaml";
  }

  return text === "" || Result.isSuccess(Schema.decodeResult(JsonText)(text)) ? "Json" : "Jsonc";
};

const parsers = {
  Json: Jsonc.parse,
  Json5: Json5.parse,
  Jsonc: (text: string) => Jsonc.parse(text, { allowTrailingComma: true }),
  Yaml: Yaml.parse,
};

const parse = (
  path: string,
  text: string
): Result.Result<
  { readonly format: Errors.DocumentFormat; readonly input: unknown },
  Errors.InvalidSyntax
> => {
  const format = formatOf(path, text);

  return Result.mapBoth(parsers[format](text), {
    onFailure: ({ message }) => Errors.InvalidSyntax.make({ format, path, reason: message }),
    onSuccess: (input) => ({ format, input }),
  });
};

const parseFile = Effect.fnUntraced(function* (path: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(path);
  const parsed = yield* Effect.fromResult(parse(path, text));

  return { ...parsed, text };
});

const invalidContent =
  (path: string) =>
  ({ message }: Schema.SchemaError) =>
    Errors.InvalidContent.make({ path, reason: message });

/**
 * Reads the file and decodes it. The result has the key order of the schema, so do not write it.
 *
 * @stability unstable
 */
export const readAs = Effect.fnUntraced(function* <S extends Schema.Constraint>(
  path: string,
  schema: S
) {
  const { input } = yield* parseFile(path);

  return yield* Schema.decodeUnknownEffect(schema, { errors: "all" })(input).pipe(
    Effect.mapError(invalidContent(path))
  );
});

/**
 * Reads the file and checks it. The value is the parsed input itself, not the decoded copy, because
 * decoding moves the known keys to the front.
 *
 * @stability unstable
 */
export const read = Effect.fnUntraced(function* <Value>(path: string, schema: Schema.Codec<Value>) {
  const { format, input, text } = yield* parseFile(path);

  const value = yield* Schema.decodeUnknownEffect(schema, { errors: "all" })(input).pipe(
    Effect.mapBoth({
      onFailure: invalidContent(path),
      onSuccess: (decoded) => (Schema.is(schema)(input) ? input : decoded),
    })
  );

  const document: Document<Value> = { format, path, text, value };

  return document;
});

/** Checks that the value has these fields. Their types are then no longer optional. */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- Internal validation always receives both arguments.
export const requireFields = <Value extends object, const Key extends keyof Value & string>(
  document: Document<Value>,
  keys: readonly Key[]
): Result.Result<Document<WithRequired<Value, Key>>, Errors.InvalidContent> => {
  const { path, value } = document;

  const hasFields = (candidate: Value): candidate is WithRequired<Value, Key> =>
    keys.every((key) => candidate[key] !== undefined);

  if (hasFields(value)) {
    return Result.succeed({ ...document, value });
  }

  const missing = keys.filter((key) => value[key] === undefined);

  return Result.fail(
    Errors.InvalidContent.make({
      path,
      reason: missing.map((key) => `Missing key\n  at ["${key}"]`).join("\n"),
    })
  );
};

/** A document for a file that does not exist yet. */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- Internal construction always receives both arguments.
export function make<const Path extends string, Value>(
  path: Path,
  value: Value
): Document<Value, FormatOf<Path>>;
export function make<Value>(path: string, value: Value): Document<Value>;
export function make<Value>(path: string, value: Value): Document<Value> {
  return { format: formatOf(path, ""), path, text: "", value };
}

const stringify = (value: Schema.Json, indent: string) =>
  Schema.encodeResult(Schema.fromJsonString(Schema.Json, { space: indent }))(value);

/** A label is a key with its colon. JSON5 reads the labels of all three formats. */
const keyOf = (label: string): string =>
  Json5.parse(`{${label}0}`).pipe(
    Result.map((input) => (Json.isJsonObject(input) ? Record.keys(input).join("") : label)),
    Result.getOrElse(() => label)
  );

const edit = (path: string, text: string, before: Json.JsonObject, after: Json.JsonObject) => {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const source = text.replaceAll("\r\n", "\n");

  if (text === "") {
    return isYaml(path)
      ? Yaml.stringify(after)
      : Result.map(stringify(after, "  "), (value) => `${value}\n`);
  }

  if (isYaml(path)) {
    return Result.succeed(EditYaml.editYaml(source, { after, before }).replaceAll("\n", newline));
  }

  const failures: Schema.SchemaError[] = [];

  const rendered = EditJson.editJson(
    source,
    { after, before },
    {
      indent: /^[\t ]+(?=[^\s/])/mu.exec(text)?.[0] ?? (text.trim().includes("\n") ? "  " : ""),
      keyOf,
      stringify: (value, indent) => {
        const encoded = stringify(value, indent);

        if (Result.isSuccess(encoded)) {
          return encoded.success;
        }

        const { failure } = encoded;

        failures.push(failure);

        return "";
      },
    }
  );

  const [failure] = failures;

  return failure === undefined
    ? Result.succeed(rendered.replaceAll("\n", newline))
    : Result.fail(failure);
};

/** The new text, if it says the same as the value. */
const render = (path: string, text: string, after: Json.JsonObject) =>
  Result.gen(function* () {
    const { input } = yield* parse(path, text === "" ? "{}" : text);
    const before = Json.isJsonObject(input) ? input : {};

    if (text !== "" && Json.isSameJson(before, after)) {
      return text;
    }

    const rendered = yield* edit(path, text, before, after);
    const written = yield* parse(path, rendered);

    return yield* Equal.equals(written.input, after)
      ? Result.succeed(rendered)
      : Result.fail(Errors.UnsafeWrite.make({ path }));
  });

/**
 * Checks the value and writes it into the text that was read. The new text is parsed again before
 * it is written, so a change that this module cannot make leaves the file as it is.
 *
 * @stability unstable
 */
export const write = Effect.fnUntraced(function* <Value>(
  { path, text, value }: Document<Value>,
  schema: Schema.Codec<Value>
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const after = yield* Schema.encodeEffect(schema)(value).pipe(
    // The value itself is written: the encoded copy has the key order of the schema.
    Effect.andThen(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(value)),
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Json.JsonObject))),
    Effect.mapError(invalidContent(path))
  );

  const rendered = yield* render(path, text, after).pipe(
    Result.mapError(() => Errors.UnsafeWrite.make({ path })),
    Effect.fromResult
  );

  return yield* fileSystem.writeFileString(path, rendered);
});
