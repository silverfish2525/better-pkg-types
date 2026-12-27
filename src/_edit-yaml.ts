import * as YamlText from "effect/encoding/Yaml";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Yaml from "yaml";

import { matchElements } from "./_edit-json";
import * as Json from "./_json";

const setScalar = (node: Yaml.Scalar, value: string | number | boolean | null): void => {
  node.value = value;
};

/** Changes a map in place, so that the comments and quotes of the entries that stay are kept. */
const editMap = (
  document: Yaml.Document,
  map: Yaml.YAMLMap,
  before: Json.JsonObject,
  after: Json.JsonObject
): void => {
  const keys = Record.keys(after);

  for (const key of Record.keys(before)) {
    if (!Record.has(after, key)) {
      map.delete(key);
    }
  }

  for (const key of keys) {
    const node = map.get(key, true);
    const old = before[key];
    const value = after[key];

    if (!Json.isSameJson(old, value)) {
      map.set(
        document.createNode(key),
        editNode(document, Yaml.isNode(node) ? node : undefined, old, value ?? null)
      );
    }
  }

  const kept = Record.keys(before).filter((key) => Record.has(after, key));

  if (
    !Json.isSameJson(
      kept,
      keys.filter((key) => Record.has(before, key))
    )
  ) {
    map.items.sort(
      (left, right) => keys.indexOf(String(left.key)) - keys.indexOf(String(right.key))
    );
  }
};

const editNode = (
  document: Yaml.Document,
  node: Yaml.Node | null | undefined,
  before: Schema.Json | undefined,
  after: Schema.Json
): Yaml.Node => {
  if (Yaml.isNode(node) && Json.isSameJson(before, after)) {
    return node;
  }

  if (Yaml.isMap(node) && Json.isJsonObject(before) && Json.isJsonObject(after)) {
    editMap(document, node, before, after);

    return node;
  }

  if (Yaml.isSeq(node) && Json.isJsonArray(before) && Json.isJsonArray(after)) {
    const { items } = node;

    node.items = matchElements(before, after).map((match, index) => {
      const oldIndex = Option.getOrElse(match, () => -1);

      const item = items[oldIndex];

      return editNode(
        document,
        Yaml.isNode(item) ? item : undefined,
        before[oldIndex],
        after[index] ?? null
      );
    });

    return node;
  }

  if (Yaml.isScalar(node) && !Json.isJsonObject(after) && !Json.isJsonArray(after)) {
    setScalar(node, after);

    return node;
  }

  return document.createNode(after);
};

const preserveValues = (
  text: string,
  rendered: string,
  original: Yaml.Document,
  before: Json.JsonObject,
  after: Json.JsonObject
): string => {
  const parsed = Yaml.parseDocument(rendered);
  const edits: { start: number; end: number; value: string }[] = [];

  const restore = (old: Yaml.Node, current: Yaml.Node): void => {
    if (Predicate.isNullish(old.range) || Predicate.isNullish(current.range)) {
      return;
    }

    const [oldStart, oldEnd] = old.range;
    const [start, end] = current.range;
    const value = text.slice(oldStart, oldEnd);

    if (
      !value.includes("\n") ||
      oldStart - text.lastIndexOf("\n", oldStart - 1) ===
        start - rendered.lastIndexOf("\n", start - 1)
    ) {
      edits.push({ start, end, value });
    }
  };

  const walkMap = (
    old: Yaml.YAMLMap,
    current: Yaml.YAMLMap,
    left: Json.JsonObject,
    right: Json.JsonObject
  ): void => {
    for (const key of Record.keys<string, Schema.Json>(right)) {
      if (Record.has(left, key)) {
        const previous = old.get(key, true);
        const next = current.get(key, true);

        walk(
          Yaml.isNode(previous) ? previous : undefined,
          Yaml.isNode(next) ? next : undefined,
          left[key],
          right[key]
        );
      }
    }
  };

  const walkSequence = (
    old: Yaml.YAMLSeq,
    current: Yaml.YAMLSeq,
    left: Schema.JsonArray,
    right: Schema.JsonArray
  ): void => {
    for (const [index, match] of matchElements(left, right).entries()) {
      if (Option.isSome(match)) {
        const previous = old.items[match.value];
        const next = current.items[index];

        walk(
          Yaml.isNode(previous) ? previous : undefined,
          Yaml.isNode(next) ? next : undefined,
          left[match.value],
          right[index]
        );
      }
    }
  };

  const walk = (
    old: Yaml.Node | null | undefined,
    current: Yaml.Node | null | undefined,
    left: Schema.Json | undefined,
    right: Schema.Json | undefined
  ): void => {
    if (!Yaml.isNode(old) || !Yaml.isNode(current)) {
      return;
    }

    if (
      Json.isSameJson(left, right) &&
      (Yaml.isScalar(old) || (Yaml.isCollection(old) && old.flow === true))
    ) {
      restore(old, current);

      return;
    }

    if (
      Yaml.isMap(old) &&
      old.flow !== true &&
      Yaml.isMap(current) &&
      current.flow !== true &&
      Json.isJsonObject(left) &&
      Json.isJsonObject(right)
    ) {
      walkMap(old, current, left, right);
    }

    if (
      Yaml.isSeq(old) &&
      old.flow !== true &&
      Yaml.isSeq(current) &&
      current.flow !== true &&
      Json.isJsonArray(left) &&
      Json.isJsonArray(right)
    ) {
      walkSequence(old, current, left, right);
    }
  };

  walk(original.contents, parsed.contents, before, after);

  let restored = rendered;

  for (const { start, end, value } of edits.toSorted((left, right) => right.start - left.start)) {
    restored = restored.slice(0, start) + value + restored.slice(end);
  }

  const checked = YamlText.parse(restored);

  return Result.isSuccess(checked) &&
    Schema.is(Json.JsonObject)(checked.success) &&
    Json.isSameJson(checked.success, after)
    ? restored
    : rendered;
};

/** Changes the text so that it says `after` in place of `before`, and keeps the comments. */
export const editYaml = (
  text: string,
  { after, before }: { readonly after: Json.JsonObject; readonly before: Json.JsonObject }
): string => {
  if (Json.isSameJson(before, after)) {
    return text;
  }

  const document = Yaml.parseDocument(text);
  const original = document.clone();
  const indent = /^(?<space> +)[^\s#-]/mu.exec(text)?.groups?.["space"]?.length ?? 2;

  if (Yaml.isMap(document.contents)) {
    editMap(document, document.contents, before, after);
  }

  const rendered = document.toString({
    flowCollectionPadding: !/[[{][^\s\]}]/u.test(text),
    indent,
    indentSeq: !/^(?<space> *)[^\s#-][^\n]*:\n\k<space>- /mu.test(text),
    lineWidth: 0,
    verifyAliasOrder: false,
  });

  return preserveValues(text, rendered, original, before, after);
};
