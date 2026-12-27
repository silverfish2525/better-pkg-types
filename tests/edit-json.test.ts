import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Json5 from "effect/encoding/Json5";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { editJson } from "../src/_edit-json";
import { isJsonObject } from "../src/_json";

const options = (indent = "  ") => ({
  indent,
  keyOf: (label: string) =>
    Json5.parse(`{${label}0}`).pipe(
      Result.map((value) => (isJsonObject(value) ? Record.keys(value).join("") : label)),
      Result.getOrElse(() => label)
    ),
  stringify: (value: Schema.Json, space: string) =>
    Schema.encodeResult(Schema.fromJsonString(Schema.Json, { space }))(value).pipe(
      Result.getOrElse(() => "")
    ),
});

it.effect.prop(
  "preserves values and comments of retained array elements",
  {
    values: Schema.Array(Schema.Json),
    mask: Schema.Array(Schema.Boolean),
    reverse: Schema.Boolean,
  },
  ({ values, mask, reverse }) =>
    Effect.gen(function* () {
      const generated = values.map((value, id) => ({ id, value }));

      const rows = generated.map(
        (value) => `  ${options().stringify(value, "")}, // id-${value.id}-end`
      );

      const text = `[\n${rows.join("\n")}\n]\n`;
      const input = yield* Effect.fromResult(Json5.parse(text));

      const before = yield* Schema.decodeUnknownEffect(
        Schema.Array(Schema.Struct({ id: Schema.Finite, value: Schema.Json }))
      )(input);

      const kept = before.filter((_, index) => mask[index] ?? true);

      const after = [{ id: -1, value: null }, ...(reverse ? kept.toReversed() : kept)];
      const unchanged = editJson(text, { before, after: before }, options());
      const output = editJson(text, { before, after }, options());
      const parsed = yield* Effect.fromResult(Json5.parse(output));

      assert.strictEqual(unchanged, text);
      assert.deepStrictEqual(parsed, after);

      for (const { id } of before) {
        assert.isAtMost(output.split(`// id-${id}-end`).length, 2);
      }

      for (const { id } of kept) {
        assert.include(output, `// id-${id}-end`);
      }
    }),
  { arbitrary: { seed: 7, runs: 2500 } }
);

it.effect("edits JSONC, JSON5, and compact JSON while retaining layout", (context) =>
  Effect.gen(function* () {
    const inputs = [
      [
        source,
        {
          files: ["src"],
          main: "a.js",
          compilerOptions: { strict: true, target: "es2022", module: "esnext" },
          list: ["c", "z", "a"],
        },
        "  ",
      ],
      [
        source,
        { main: "a.js", name: "y", list: [], files: ["dist", "src", "lib"], compilerOptions: {} },
        "  ",
      ],
      [
        String.raw`{name:'a', 'it\'s': +1, /* c */ x: [], e: {}}`,
        { name: "a", "it's": 2, x: [1], e: { q: { r: 1 } } },
        "  ",
      ],
      ['{"a":1,"b":[1]}', { a: 1, b: [1, 2], c: { d: 1 } }, ""],
    ] as const;

    const written: string[] = [];

    for (const [text, after, indent] of inputs) {
      const input = yield* Effect.fromResult(Json5.parse(text));

      const before = yield* Schema.decodeUnknownEffect(Schema.Json)(input);

      const edited = editJson(text, { before, after }, options(indent));
      const parsed = yield* Effect.fromResult(Json5.parse(edited));

      assert.deepStrictEqual(parsed, after);
      written.push(edited);
    }

    context.expect(written).toMatchInlineSnapshot(`
      [
        "// file
      {
        // Header about the file.

        "files": ["src"],
        /* two */ "main": "a.js",
        "compilerOptions": {
          /* Strictness */
          "strict": true, // yes
          // target
          "target": "es2022",  // last
          "module": "esnext"
        },
        "list": [
          "c",
          "z", // about b
          "a" // about a
        ],
      }
      // end
      ",
        "// file
      {
        /* two */ "main": "a.js",
        // Header about the file.

        // the name
        "name": "y", // trailing name
        "list": [],
        "files": ["dist", "src", "lib"],
        "compilerOptions": {},
      }
      // end
      ",
        "{name:'a', 'it\\'s': 2, /* c */ x: [
          1
        ], e: {
          "q": {
            "r": 1
          }
        }}",
        "{"a":1,"b":[1,2],"c":{"d":1}}",
      ]
    `);
  })
);

const source = `// file
{
  // Header about the file.

  // the name
  "name": "x", // trailing name
  "files": ["dist", "src"], /* two */ "main": "a.js",
  "compilerOptions": {
    /* Strictness */
    "strict": true, // yes
    // target
    "target": "es2022"  // last
  },
  "list": [
    "a", // about a
    "b", // about b
    "c"
  ],
}
// end
`;

it.effect("replaces null array and object values and keeps their comments", () =>
  Effect.gen(function* () {
    const before = { tag: null, list: [null] };
    const after = { tag: "new", list: [1], empty: null };
    const text = '{"tag": null, "list": [/* here */ null]}';
    const written = editJson(text, { before, after }, options());
    const parsed = yield* Effect.fromResult(Json5.parse(written));

    assert.deepStrictEqual(parsed, after);
    assert.include(written, "/* here */");
  })
);

it.effect("does not copy inline comments into separators", () =>
  Effect.sync(() => {
    const before = { name: "a", version: "1.0.0" };

    const output = editJson(
      '{"name":"a", /* v */ "version":"1.0.0"}',
      { before, after: { ...before, private: true } },
      options("")
    );

    assert.strictEqual(output.split("/* v */").length, 2);
  })
);
