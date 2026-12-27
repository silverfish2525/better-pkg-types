import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as Json5 from "effect/encoding/Json5";
import * as Jsonc from "effect/encoding/Jsonc";
import * as Yaml from "effect/encoding/Yaml";
import * as Equal from "effect/Equal";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import * as EditJson from "./_edit-json";
import * as File from "./_file";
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

const JsonText = Schema.fromJsonString(Schema.Unknown);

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
  const content = text.replace(/^\uFEFF/u, "");
  const format = formatOf(path, content);

  const parsed = Result.try({
    try: () => parsers[format](content),
    catch: () =>
      Errors.InvalidSyntax.make({ format, path, reason: "The file is nested too deeply." }),
  });

  if (Result.isFailure(parsed)) {
    return Result.fail(parsed.failure);
  }

  return Result.mapBoth(parsed.success, {
    onFailure: ({ message }) => Errors.InvalidSyntax.make({ format, path, reason: message }),
    onSuccess: (input) => ({ format, input }),
  });
};

const tooDeep = (
  root: Readonly<Record<string, unknown>> | readonly unknown[],
  limit = 100
): boolean => {
  const stack = [{ value: root, depth: 0 }];

  for (let item = stack.pop(); item !== undefined; item = stack.pop()) {
    const { value, depth } = item;

    if (depth >= limit) {
      return true;
    }

    const children = Json.isRecord(value) ? Record.values(value) : value;

    for (const child of children) {
      if (Array.isArray(child) || Json.isRecord(child)) {
        stack.push({ value: child, depth: depth + 1 });
      }
    }
  }

  return false;
};

const parseFile = Effect.fnUntraced(function* (path: string) {
  const text = yield* File.readText(path);
  const parsed = yield* Effect.fromResult(parse(path, text));

  if (
    parsed.format !== "Yaml" &&
    (Array.isArray(parsed.input) || Json.isRecord(parsed.input)) &&
    tooDeep(parsed.input, 4096)
  ) {
    return yield* Errors.InvalidSyntax.make({
      path,
      format: parsed.format,
      reason: "The file is nested too deeply.",
    });
  }

  return { ...parsed, text };
});

const handleDepth = (path: string, format: Errors.DocumentFormat) =>
  Effect.catchDefect((defect) =>
    defect instanceof RangeError
      ? Effect.fail(
          Errors.InvalidSyntax.make({ path, format, reason: "The file is nested too deeply." })
        )
      : Effect.die(defect)
  );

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
  const { format, input } = yield* parseFile(path);

  return yield* Effect.suspend(() =>
    Schema.decodeUnknownEffect(schema, { errors: "all" })(input)
  ).pipe(Effect.mapError(invalidContent(path)), handleDepth(path, format));
});

/**
 * Reads the file and checks it. The value is the parsed input itself, not the decoded copy, because
 * decoding moves the known keys to the front.
 *
 * @stability unstable
 */
export const read = Effect.fnUntraced(function* <Value>(path: string, schema: Schema.Codec<Value>) {
  const { format, input, text } = yield* parseFile(path);

  const value = yield* Effect.suspend(() =>
    Schema.decodeUnknownEffect(schema, { errors: "all" })(input)
  ).pipe(
    Effect.mapBoth({
      onFailure: invalidContent(path),
      onSuccess: (decoded) => (Schema.is(schema)(input) ? input : decoded),
    }),
    handleDepth(path, format)
  );

  const document: Document<Value> = { format, path, text, value };

  return document;
});

/** Checks that the value has these fields. Their types are then no longer optional. */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- Internal validation always receives both arguments.
export const requireFields = <
  Value extends object,
  Key extends keyof Value,
  Format extends Errors.DocumentFormat,
>(
  document: Document<Value, Format>,
  keys: readonly (keyof Value & string)[]
): Result.Result<Document<WithRequired<Value, Key>, Format>, Errors.InvalidContent> => {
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

export type NewDocument<Path extends string, Value> = Document<Value, FormatOf<Path>> & {
  readonly path: Path;
  readonly text: "";
};

/** A document for a file that does not exist yet. */
// oxlint-disable-next-line effecttsgo/missing-pipeable-signature -- Internal construction always receives both arguments.
export function make<const Path extends string, Value>(
  path: Path,
  value: Value
): NewDocument<Path, Value>;
export function make<Value>(path: string, value: Value): Document<Value> & { readonly text: "" } {
  return { format: formatOf(path, ""), path, text: "", value };
}

const stringify = (value: Schema.Json, indent: string) =>
  Schema.encodeResult(Schema.fromJsonString(Schema.Json, { space: indent }))(value);

/** A label is a key with its colon. JSON5 reads the labels of all three formats. */
const keyOf = (label: string): string =>
  Json5.parse(`{${label}0}`).pipe(
    Result.map((input) => (Json.isRecord(input) ? Record.keys(input).join("") : label)),
    Result.getOrElse(() => label)
  );

const edit = Effect.fnUntraced(function* (
  path: string,
  text: string,
  before: Json.JsonObject,
  after: Json.JsonObject
) {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const source = text.replaceAll("\r\n", "\n");

  if (text === "") {
    return yield* isYaml(path)
      ? Effect.fromResult(Yaml.stringify(after))
      : stringify(after, "  ").pipe(
          Result.map((value) => `${value}\n`),
          Effect.fromResult
        );
  }

  if (isYaml(path)) {
    // oxlint-disable-next-line typescript/promise-function-async -- Effect code has no async functions; Effect.promise takes this promise.
    const { editYaml } = yield* Effect.promise(() => import("./_edit-yaml"));

    return editYaml(source, { after, before }).replaceAll("\n", newline);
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

  if (failure !== undefined) {
    return yield* failure;
  }

  return rendered.replaceAll("\n", newline);
});

/** The new text, if it says the same as the value. */
const render = Effect.fnUntraced(function* (path: string, text: string, after: Json.JsonObject) {
  const { input } = yield* Effect.fromResult(parse(path, text === "" ? "{}" : text));
  const original = Json.isRecord(input) ? input : {};

  if (tooDeep(original) || !Schema.is(Json.JsonObject)(original)) {
    return yield* Errors.UnsafeWrite.make({ path });
  }

  if (text !== "" && Json.isSameJson(original, after)) {
    return text;
  }

  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const edited = yield* edit(path, text.slice(bom.length), original, after);
  const rendered = bom + edited;
  const written = yield* Effect.fromResult(parse(path, rendered));

  if (!Equal.equals(written.input, after)) {
    return yield* Errors.UnsafeWrite.make({ path });
  }

  return rendered;
});

/**
 * Checks the value and writes it into the text that was read. The new text is parsed again before
 * it is written, so a change that this module cannot make leaves the file as it is.
 *
 * @stability unstable
 */
export const write = Effect.fnUntraced(function* <
  SchemaValue extends Json.JsonObject,
  Value extends SchemaValue,
  Format extends Errors.DocumentFormat,
>(document: Document<Value, Format>, schema: Schema.Codec<SchemaValue>) {
  const { path, text, value } = document;
  const unsafeWrite = Errors.UnsafeWrite.make({ path });

  if (tooDeep(value)) {
    return yield* unsafeWrite;
  }

  const after = yield* Schema.encodeEffect(schema)(value).pipe(
    // The value itself is written: the encoded copy has the key order of the schema.
    Effect.andThen(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(value)),
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Json.JsonObject))),
    Effect.mapError(invalidContent(path))
  );

  const rendered = yield* render(path, text, after).pipe(Effect.mapError(() => unsafeWrite));

  yield* File.save(path, text === "" ? undefined : text, rendered);

  return { ...document, text: rendered };
});
