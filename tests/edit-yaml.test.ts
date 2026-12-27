import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Yaml from "effect/encoding/Yaml";
import * as Schema from "effect/Schema";

import { editYaml } from "../src/_edit-yaml";

it.effect.prop(
  "preserves unchanged source lines in YAML block maps and sequences",
  { n: Schema.Int, flag: Schema.Boolean, alternate: Schema.Boolean },
  ({ n: number, flag, alternate }) =>
    Effect.gen(function* () {
      const n = Math.abs(number);

      const kept = [
        "outer:",
        `  compact: {"k":${n}}`,
        "  sequence:",
        `    - [${n},${flag}] # item`,
        "    - >",
        "      folded",
        "      text",
        "other: [0,true]",
      ];

      const value = {
        outer: { compact: { k: n }, sequence: [[n, flag], "folded text\n"] },
        other: [0, true],
        change: alternate ? "old" : "first",
      };

      const after = { ...value, change: alternate ? "new" : "second" };
      const text = [...kept, `change: ${value.change}`, ""].join("\n");
      const unchanged = editYaml(text, { before: value, after: value });
      const edited = editYaml(text, { before: value, after });
      const parsed = yield* Effect.fromResult(Yaml.parse(edited));

      assert.deepStrictEqual(parsed, after);
      assert.strictEqual(unchanged, text);

      for (const line of kept) {
        assert.include(edited.split("\n"), line);
      }
    }),
  { arbitrary: { seed: 21, runs: 1200 } }
);
