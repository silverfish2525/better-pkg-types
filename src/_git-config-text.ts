import * as Result from "effect/Result";

/** Blank lines and comments. */
const BLANK_RE = /(?:[\t \r\n]|[#;][^\n]*)+/uy;

const SECTION_RE =
  /\[(?<section>[\dA-Za-z.-]+)(?:[\t ]+"(?<subsection>(?:\\[^\n]|[^"\\\n])*)")?\]/uy;

/** A name without `=` means `true`. */
const NAME_RE = /(?<name>[A-Za-z][\dA-Za-z-]*)[\t ]*(?:(?<equals>=)|(?=\r?\n|$))/uy;

const VALUE_RE =
  /(?:\\(?:\r?\n|$)|\\["\\bnt]|"(?:\\\r?\n|\\["\\bnt]|[^"\\\n])*"|[^\n"#;\\])*(?=[#;\n]|$)/uy;

const PART_RE =
  /(?<continued>\\(?:\r?\n|$))|\\(?<escape>["\\bnt])|(?<quote>")|(?<space>[\t \r\n])|[^]/gu;

const escapes = new Map([
  ["b", "\b"],
  ["n", "\n"],
  ["t", "\t"],
]);

interface EntryText {
  readonly end: number;
  /** The section in lower case, and the subsection as written, joined with a dot. */
  readonly section: string;
  readonly name: string;
  readonly start: number;
  readonly value: string | true;
}

interface SectionText {
  /** Where a new entry of this section goes. */
  readonly end: number;
  readonly section: string;
}

export interface GitConfigText {
  readonly entries: readonly EntryText[];
  readonly sections: readonly SectionText[];
}

/** Removes quotes and escapes, and the spaces around the value that are not in quotes. */
const readValue = (source: string): string => {
  let isQuoted = false;
  let text = "";
  let length = 0;

  for (const { 0: part, groups } of source.matchAll(PART_RE)) {
    if (groups?.["quote"] !== undefined) {
      isQuoted = !isQuoted;
      ({ length } = text);
    } else if (groups?.["continued"] === undefined) {
      const isEdge = groups?.["space"] !== undefined && !isQuoted;

      if (!isEdge || text !== "") {
        const escape = groups?.["escape"];

        text += escape === undefined ? part : (escapes.get(escape) ?? escape);
      }

      if (!isEdge) {
        ({ length } = text);
      }
    }
  }

  return text.slice(0, length);
};

const sectionOf = (section: string, subsection: string | undefined): string =>
  subsection === undefined
    ? section.toLowerCase()
    : `${section.toLowerCase()}.${subsection.replaceAll(/\\(?<character>.)/gu, "$<character>")}`;

/** Reads the entries and where they are, or fails with the line that git also refuses. */
export const parseText = (text: string): Result.Result<GitConfigText, number> => {
  const entries: EntryText[] = [];
  const sections: SectionText[] = [];
  let position = text.startsWith("\uFEFF") ? 1 : 0;

  const take = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = position;

    const match = pattern.exec(text);

    position += match?.[0].length ?? 0;

    return match;
  };

  take(BLANK_RE);

  while (position < text.length) {
    const start = position;
    const header = take(SECTION_RE)?.groups;
    // Git also accepts entries above the first section.
    const section = sections.at(-1)?.section ?? "";

    if (header?.["section"] === undefined) {
      const entry = take(NAME_RE)?.groups;
      const value = entry?.["equals"] === undefined ? undefined : take(VALUE_RE);

      if (entry?.["name"] === undefined || value === null) {
        return Result.fail(text.slice(0, start).split("\n").length);
      }

      entries.push({
        end: start + text.slice(start, position).replace(/[\t \r]+$/u, "").length,
        name: entry["name"].toLowerCase(),
        section,
        start,
        value: value === undefined ? true : readValue(value[0]),
      });

      sections.push({ end: position, section });
    } else {
      sections.push({ end: position, section: sectionOf(header["section"], header["subsection"]) });
    }

    take(BLANK_RE);
  }

  return Result.succeed({ entries, sections });
};

const quote = (value: string): string => {
  const escaped = value
    .replaceAll(/["\\]/gu, String.raw`\$&`)
    .replaceAll("\n", String.raw`\n`)
    .replaceAll("\t", String.raw`\t`)
    .replaceAll("\b", String.raw`\b`);

  return /[#;]|^[\t \r\n]|[\t \r\n]$/u.test(value) ? `"${escaped}"` : escaped;
};

const headerOf = (section: string): string => {
  const dot = section.indexOf(".");

  return dot === -1
    ? `[${section}]`
    : `[${section.slice(0, dot)} "${section.slice(dot + 1).replaceAll(/["\\]/gu, String.raw`\$&`)}"]`;
};

/** An entry with its line, when nothing else is on that line. */
const lineOf = (text: string, { end, start }: EntryText): readonly [start: number, end: number] => {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end);

  return /^[\t \r]*$/u.test(text.slice(lineStart, start)) &&
    /^[\t \r]*$/u.test(text.slice(end, lineEnd === -1 ? undefined : lineEnd))
    ? [lineStart, lineEnd === -1 ? text.length : lineEnd + 1]
    : [start, end];
};

/** An unescaped backslash at EOF continues the value onto the next line. */
const continuesAtEnd = (text: string, entry: EntryText | undefined): boolean =>
  entry?.end === text.length && /(?:^|[^\\])(?:\\\\)*\\(?:\r?\n)?$/u.test(text.slice(entry.start));

/** Gives a key exactly these values. Other lines stay as they are. */
export const setValues = (
  text: string,
  { entries, sections }: GitConfigText,
  {
    name,
    section,
    values,
  }: { readonly name: string; readonly section: string; readonly values: readonly string[] }
): string => {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = values.map((value) => `${name} = ${quote(value)}`);
  const old = entries.filter((entry) => entry.section === section && entry.name === name);

  const added = lines
    .slice(old.length)
    .map((line) => `\t${line}`)
    .join(newline);

  const last = old.at(-1);
  const place = last?.end ?? sections.findLast((entry) => entry.section === section)?.end;

  const edits = old.map((entry, index) => {
    const line = lines[index];
    const isSame = entry.value === values[index];

    if (line === undefined) {
      const [start, end] = lineOf(text, entry);

      return { end, start, text: "" };
    }

    return {
      end: entry.end,
      start: entry.start,
      text: isSame
        ? text.slice(entry.start, entry.end)
        : line + (text[entry.end - 1] === "\n" ? newline : ""),
    };
  });

  if (added !== "" && place !== undefined) {
    const lineEnd = text.indexOf("\n", place);
    const at = lineEnd === -1 ? text.length : lineEnd + 1;

    const previous = entries.findLast((entry) => entry.end === place);
    const changesLast = last !== undefined && last.value !== values[old.length - 1];
    const continued = !changesLast && continuesAtEnd(text, previous);

    const gap = text[at - 1] === "\n" ? "" : newline;

    edits.push({ end: at, start: at, text: `${gap}${continued ? newline : ""}${added}${newline}` });
  }

  const edited = edits.reduceRight(
    (result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end),
    text
  );

  if (added === "" || place !== undefined) {
    return edited;
  }

  // A backslash at the end continues the last value on the next line, so that takes one more line.
  const isContinued = continuesAtEnd(text, entries.at(-1));
  const gap = text === "" || text.endsWith("\n") ? "" : newline;

  return `${text}${gap}${isContinued ? newline : ""}${headerOf(section)}${newline}${added}${newline}`;
};
