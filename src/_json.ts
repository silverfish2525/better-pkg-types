import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

export const JsonObject = Schema.Record(Schema.String, Schema.Json);

export type JsonObject = typeof JsonObject.Type;

export const isJsonObject = (value: unknown): value is JsonObject => Predicate.isObject(value);

export const isJsonArray = (value: Schema.Json | undefined): value is Schema.JsonArray =>
  Predicate.isObjectOrArray(value) && !Predicate.isObject(value);

const isKnownJsonObject = (value: Schema.Json | undefined): value is JsonObject =>
  Predicate.isObject(value);

/** `Json` has its own object type, from which `Record.keys` cannot infer. */
const keysOf = (value: JsonObject): readonly string[] => Record.keys(value);

/** Unlike `Equal.equals`, two objects with another key order are not the same. */
export const isSameJson = (
  left: Schema.Json | undefined,
  right: Schema.Json | undefined
): boolean => {
  if (isJsonArray(left) && isJsonArray(right)) {
    return (
      left.length === right.length && left.every((value, index) => isSameJson(value, right[index]))
    );
  }

  if (isKnownJsonObject(left) && isKnownJsonObject(right)) {
    const keys = keysOf(left);

    return (
      isSameJson(keys, keysOf(right)) && keys.every((key) => isSameJson(left[key], right[key]))
    );
  }

  return left === right;
};
