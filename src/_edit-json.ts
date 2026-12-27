import * as Array from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import type * as Schema from "effect/Schema";

import * as Json from "./_json";

/** A piece of JSON, JSONC or JSON5. The text was parsed before, so the pattern refuses nothing. */
const TOKEN_RE =
  /(?<space>\s+)|(?<comment>\/\/[^\n\r]*|\/\*[\s\S]*?\*\/)|(?<content>"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[{}[\],:]|(?:(?!\/[/*])[^\s{}[\],:"'])+)/gu;

interface Token {
  readonly kind: "Comment" | "Content" | "Space";
  readonly text: string;
}

/** A member of an object or an element of an array, with the comments that belong to it. */
interface Item {
  /** Comments between the value and its comma. */
  readonly beforeComma: string;
  /** The source of `"key": `, or `""` in an array. */
  readonly label: string;
  /** From the previous item to this one: the line break, the comments above, the indentation. */
  readonly lead: string;
  /** Comments after the comma, on the same line. */
  readonly tail: string;
  readonly value: Node;
}

interface Node {
  /** The text between the last item and the closing bracket. */
  readonly closing: string;
  readonly hasTrailingComma: boolean;
  readonly items: readonly Item[];
  readonly text: string;
}

/** An item as it is written: its value is already text. */
interface WrittenItem extends Omit<Item, "value"> {
  readonly text: string;
}

export interface EditOptions {
  /** One level of indentation, or `""` for JSON on one line. */
  readonly indent: string;
  /** The key of a label, which can have escapes, single quotes or no quotes. */
  readonly keyOf: (label: string) => string;
  readonly stringify: (value: Schema.Json, indent: string) => string;
}

const kindOf = (groups: Record<string, string | undefined> | undefined): Token["kind"] => {
  if (groups?.["space"] !== undefined) {
    return "Space";
  }

  return groups?.["comment"] === undefined ? "Content" : "Comment";
};

const tokensOf = (text: string): readonly Token[] =>
  Array.fromIterable(text.matchAll(TOKEN_RE)).map(({ 0: match, groups }) => ({
    kind: kindOf(groups),
    text: match,
  }));

const textOf = (tokens: readonly Token[]): string => tokens.map(({ text }) => text).join("");

/** Splits at the first line break, so that a comment on the same line stays with the item before. */
const splitLine = (tokens: readonly Token[]): readonly [tail: string, rest: string] => {
  const index = tokens.findIndex(({ kind, text }) => kind === "Space" && text.includes("\n"));

  return index === -1
    ? ["", textOf(tokens)]
    : [textOf(tokens.slice(0, index)), textOf(tokens.slice(index))];
};

const parseNode = (text: string): readonly [before: string, root: Node, after: string] => {
  const tokens = tokensOf(text);
  let position = 0;

  const isNext = (character: string): boolean => tokens[position]?.text === character;

  const takeSpace = (): readonly Token[] => {
    const start = position;

    while (position < tokens.length && tokens[position]?.kind !== "Content") {
      position += 1;
    }

    return tokens.slice(start, position);
  };

  const takeLabel = (): string => {
    const start = position;

    while (!isNext(":")) {
      position += 1;
    }

    position += 1;
    takeSpace();

    return textOf(tokens.slice(start, position));
  };

  const takeNode = (): Node => {
    const start = position;
    const isObject = isNext("{");
    const isContainer = isObject || isNext("[");
    const items: Array<Item> = [];
    let lead = "";
    let hasTrailingComma = false;

    position += 1;

    if (isContainer) {
      lead = textOf(takeSpace());

      while (!isNext("}") && !isNext("]")) {
        const label = isObject ? takeLabel() : "";
        const value = takeNode();
        const afterValue = takeSpace();

        hasTrailingComma = isNext(",");

        if (hasTrailingComma) {
          position += 1;
        }

        const beforeComma = hasTrailingComma ? textOf(afterValue) : "";
        const [tail, rest] = splitLine(hasTrailingComma ? takeSpace() : afterValue);

        items.push({ beforeComma, label, lead, tail, value });
        lead = rest;
      }

      position += 1;
    }

    return { closing: lead, hasTrailingComma, items, text: textOf(tokens.slice(start, position)) };
  };

  const before = textOf(takeSpace());
  const root = takeNode();

  return [before, root, textOf(tokens.slice(position))];
};

/** The comments above an item that a blank line separates from it: they stay when it goes. */
const detachedOf = (lead: string): string => {
  const tokens = tokensOf(lead);

  const index = tokens.findLastIndex(
    ({ kind, text }) => kind === "Space" && /\n[^\n]*\n/u.test(text)
  );

  const above = tokens.slice(0, Math.max(index, 0));

  return above.some(({ kind }) => kind === "Comment") ? `${textOf(above)}\n` : "";
};

/** Moves the detached comments of removed items to the next item that stays, or to the end. */
const removeItems = ({ closing, items }: Node, isKept: (item: Item, index: number) => boolean) => {
  let carried = "";

  const leads = items.map((item, index) => {
    if (isKept(item, index)) {
      const lead = carried + item.lead;

      carried = "";

      return lead;
    }

    carried += detachedOf(item.lead);

    return "";
  });

  return { closing: carried + closing, leads };
};

/**
 * The keys in the order to write them. Objects list integer keys first, whatever the file has. So
 * when the caller did not move a key, the order of the file stays and new keys go after the key
 * before them.
 */
const orderKeys = (
  written: readonly string[],
  before: Json.JsonObject,
  after: Json.JsonObject
): readonly string[] => {
  const keys = Record.keys(after);
  const kept = Record.keys(before).filter((key) => Record.has(after, key));

  if (
    !Json.isSameJson(
      kept,
      keys.filter((key) => Record.has(before, key))
    )
  ) {
    return keys;
  }

  const ordered = Array.dedupe(written).filter((key) => Record.has(after, key));

  for (const [index, key] of keys.entries()) {
    if (!ordered.includes(key)) {
      ordered.splice(index === 0 ? 0 : ordered.indexOf(keys[index - 1] ?? "") + 1, 0, key);
    }
  }

  return ordered;
};

/**
 * Finds the old element for each new one: first an equal element, then the one at the same index.
 * So a comment follows its element when others are added, removed or moved.
 */
export const matchElements = (
  before: Schema.JsonArray,
  after: Schema.JsonArray
): readonly Option.Option<number>[] => {
  const used = new Set<number>();

  const claim = (index: number): Option.Option<number> => {
    if (index < 0 || index >= before.length || used.has(index)) {
      return Option.none();
    }

    used.add(index);

    return Option.some(index);
  };

  const equal = after.map((value) =>
    claim(before.findIndex((old, index) => !used.has(index) && Json.isSameJson(old, value)))
  );

  return equal.map((maybeIndex, index) => Option.orElse(maybeIndex, () => claim(index)));
};

const makeEditor = ({ indent, keyOf, stringify }: EditOptions) => {
  const freshText = (value: Schema.Json, lineIndent: string, isInline: boolean): string =>
    stringify(value, isInline ? "" : indent).replaceAll("\n", `\n${lineIndent}`);

  const writeContainer = (
    node: Node,
    written: readonly WrittenItem[],
    {
      closing,
      isInline,
      itemIndent,
      lineIndent,
    }: {
      readonly closing: string;
      readonly isInline: boolean;
      readonly itemIndent: string;
      readonly lineIndent: string;
    }
  ): string => {
    const spacing = (index: number) => node.items[index]?.lead.match(/^\s*/u)?.[0];
    const separator = spacing(1) ?? (indent === "" ? "" : " ");

    const leadOf = (lead: string, index: number): string => {
      if (!isInline) {
        return lead.includes("\n") ? lead : `\n${itemIndent}${lead.trimStart()}`;
      }

      if (lead.trim() !== "") {
        return lead;
      }

      return index === 0 ? (spacing(0) ?? "") : separator;
    };

    const body = written
      .map(({ beforeComma, label, lead, tail, text }, index) => {
        const comma = index < written.length - 1 || node.hasTrailingComma ? "," : "";

        return `${leadOf(lead, index)}${label}${text}${beforeComma}${comma}${tail}`;
      })
      .join("");

    if (Array.isReadonlyArrayEmpty(written)) {
      return closing.trim() === "" ? "" : closing;
    }

    return (
      body + (isInline || closing.includes("\n") ? closing : `\n${lineIndent}${closing.trim()}`)
    );
  };

  const layoutOf = (node: Node, lineIndent: string) => {
    const leads = [...node.items.map(({ lead }) => lead), node.closing];

    const itemIndent = Array.isReadonlyArrayEmpty(node.items)
      ? undefined
      : leads.map((lead) => /\n(?<space>[\t ]*)$/u.exec(lead)?.groups?.["space"])[0];

    return {
      isInline:
        indent === "" ||
        (Array.isReadonlyArrayNonEmpty(node.items) && !leads.some((lead) => lead.includes("\n"))),
      itemIndent: itemIndent ?? lineIndent + indent,
      lineIndent,
    };
  };

  const fresh = (
    label: string,
    value: Schema.Json,
    layout: ReturnType<typeof layoutOf>
  ): WrittenItem => ({
    beforeComma: "",
    label,
    lead: "",
    tail: "",
    text: freshText(value, layout.itemIndent, layout.isInline),
  });

  const editObject = (
    node: Node,
    before: Json.JsonObject,
    after: Json.JsonObject,
    lineIndent: string
  ): string => {
    const layout = layoutOf(node, lineIndent);
    const written = node.items.map(({ label }) => keyOf(label));

    const { closing, leads } = removeItems(
      node,
      (_, index) =>
        Record.has(after, written[index] ?? "") &&
        written.lastIndexOf(written[index] ?? "") === index
    );

    const items = orderKeys(written, before, after).map((key) => {
      const index = written.lastIndexOf(key);
      const item = node.items[index];
      const value = after[key] ?? null;

      return item === undefined
        ? fresh(`${stringify(key, "")}:${indent === "" ? "" : " "}`, value, layout)
        : {
            beforeComma: item.beforeComma,
            label: item.label,
            tail: item.tail,
            lead: leads[index] ?? "",
            text: edit(item.value, before[key] ?? null, value, layout.itemIndent),
          };
    });

    return `{${writeContainer(node, items, { ...layout, closing })}}`;
  };

  const editArray = (
    node: Node,
    before: Schema.JsonArray,
    after: Schema.JsonArray,
    lineIndent: string
  ): string => {
    const layout = layoutOf(node, lineIndent);
    const matches = matchElements(before, after);
    const kept = new Set(Array.getSomes(matches));
    const { closing, leads } = removeItems(node, (_, index) => kept.has(index));

    const items = Array.zipWith(after, matches, (value, maybeIndex) => {
      const index = Option.getOrElse(maybeIndex, () => -1);
      const item = node.items[index];

      return item === undefined
        ? fresh("", value, layout)
        : {
            beforeComma: item.beforeComma,
            label: item.label,
            tail: item.tail,
            lead: leads[index] ?? "",
            text: edit(item.value, before[index] ?? null, value, layout.itemIndent),
          };
    });

    return `[${writeContainer(node, items, { ...layout, closing })}]`;
  };

  const edit = (
    node: Node,
    before: Schema.Json,
    after: Schema.Json,
    lineIndent: string
  ): string => {
    if (Json.isSameJson(before, after)) {
      return node.text;
    }

    if (Json.isJsonObject(before) && Json.isJsonObject(after)) {
      return editObject(node, before, after, lineIndent);
    }

    if (Json.isJsonArray(before) && Json.isJsonArray(after)) {
      return editArray(node, before, after, lineIndent);
    }

    return freshText(after, lineIndent, false);
  };

  return edit;
};

/** Changes the text so that it says `after` in place of `before`, and keeps everything else. */
export const editJson = (
  text: string,
  { after, before }: { readonly after: Schema.Json; readonly before: Schema.Json },
  options: EditOptions
): string => {
  const [above, root, below] = parseNode(text);

  return above + makeEditor(options)(root, before, after, "") + below;
};
