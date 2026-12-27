import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import {
  findGitConfig,
  getGitConfigValue,
  getGitConfigValues,
  parseGitConfig,
  readGitConfig,
  setGitConfigValues,
  writeGitConfig,
} from "../src/index";
import { writeFixture } from "./fixtures";

it.effect("parses Git config values and preserves repeated entries", () =>
  Effect.gen(function* () {
    const text = [
      "name = before",
      "; comment",
      "[a.B]",
      "  bare",
      "  name = a\\",
      "  b # comment",
      String.raw`[remote "a\"b\\c"]`,
      String.raw`  url = " q # r "`,
      String.raw`  URL = C:\\x\t\b\n`,
      "",
    ].join("\r\n");

    const config = yield* Effect.fromResult(parseGitConfig(text));
    const values = yield* Effect.fromResult(getGitConfigValues(config, 'remote.a"b\\c.URL'));
    const last = yield* Effect.fromResult(getGitConfigValue("a.b.name")(config));

    assert.deepStrictEqual(config, {
      path: "config",
      source: text,
      text,
      entries: [
        { key: "name", value: "before" },
        { key: "a.b.bare", value: true },
        { key: "a.b.name", value: "a  b" },
        { key: 'remote.a"b\\c.url', value: " q # r " },
        { key: 'remote.a"b\\c.url', value: "C:\\x\t\b\n" },
      ],
    });
    assert.deepStrictEqual(values, [" q # r ", "C:\\x\t\b\n"]);
    assert.deepStrictEqual(last, Option.some("a  b"));
  })
);

it.effect("reports syntax errors with the line and rejects invalid keys", () =>
  Effect.gen(function* () {
    const syntax = yield* Effect.flip(
      parseGitConfig("[core]\n; valid\nname = \\q\n").pipe(Effect.fromResult)
    );

    const config = yield* Effect.fromResult(parseGitConfig(""));
    const key = yield* getGitConfigValues(config, "core").pipe(Effect.fromResult, Effect.flip);

    assert.propertyVal(syntax, "_tag", "InvalidSyntax");
    assert.strictEqual(syntax.reason, "Wrong syntax at line 3");
    assert.propertyVal(key, "_tag", "InvalidGitKey");
  })
);

it.effect("replaces, appends and removes values, and creates a new section", () =>
  Effect.gen(function* () {
    const config = yield* Effect.fromResult(
      parseGitConfig("[core]\n# keep\n\tbare\n\tname = old\n")
    );

    const replaced = yield* Effect.fromResult(
      setGitConfigValues("core.name", ["x # y", "next"])(config)
    );

    const removed = yield* Effect.fromResult(setGitConfigValues(replaced, "core.bare", []));

    const added = yield* Effect.fromResult(
      setGitConfigValues(removed, "remote.origin.url", ["https://example.com/"])
    );

    const values = yield* Effect.fromResult(getGitConfigValues("core.name")(added));

    assert.strictEqual(replaced.text, '[core]\n# keep\n\tbare\n\tname = "x # y"\n\tname = next\n');
    assert.strictEqual(removed.text, '[core]\n# keep\n\tname = "x # y"\n\tname = next\n');
    assert.strictEqual(
      added.text,
      `${removed.text}[remote "origin"]\n\turl = https://example.com/\n`
    );
    assert.deepStrictEqual(values, ["x # y", "next"]);
  })
);

it.layer(NodeServices.layer)("Git repositories", (suite) => {
  suite.effect("follows worktree and submodule metadata and writes the config", () =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({
        "worktree/.git": "gitdir: ../main/.git/worktrees/worktree\n",
        "main/.git/worktrees/worktree/commondir": "../..\n",
        "main/.git/config": "[core]\n  bare = false\n",
        "main/sub/.git": "gitdir: ../.git/modules/sub\n",
        "main/.git/modules/sub/config": "[core]\n  bare = true\n",
        "elsewhere/marker": "",
      });

      const main = yield* readGitConfig({ from: path.join(root, "worktree") });
      const direct = yield* findGitConfig({ from: path.join(root, "main") });
      const sub = yield* readGitConfig({ from: path.join(root, "main/sub") });
      const missing = yield* findGitConfig({ from: path.join(root, "elsewhere") });
      const error = yield* Effect.flip(readGitConfig({ from: path.join(root, "elsewhere") }));
      yield* writeGitConfig(sub);
      const written = yield* fs.readFileString(sub.path);

      assert.deepStrictEqual(direct, Option.some(main.path));
      assert.strictEqual(main.path, path.join(root, "main/.git/config"));
      assert.strictEqual(sub.path, path.join(root, "main/.git/modules/sub/config"));
      assert.strictEqual(written, "[core]\n  bare = true\n");
      assert.deepStrictEqual(missing, Option.none());
      assert.propertyVal(error, "_tag", "FileNotFound");
    })
  );
});

it.effect("handles end-of-file edits, empty sections, CRLF, and refused writes", () =>
  Effect.gen(function* () {
    const empty = yield* Effect.fromResult(parseGitConfig(""));
    const same = yield* Effect.fromResult(setGitConfigValues(empty, "new.key", []));
    const newSection = yield* Effect.fromResult(setGitConfigValues(empty, "new.key", [""]));
    const original = yield* Effect.fromResult(parseGitConfig("[core] key = x\r\n[other]\r\n"));
    const noChange = yield* Effect.fromResult(setGitConfigValues(original, "core.key", ["x"]));
    const removed = yield* Effect.fromResult(setGitConfigValues(original, "core.key", []));
    const end = yield* Effect.fromResult(parseGitConfig("[core]\nkey = x"));
    const removedLast = yield* Effect.fromResult(setGitConfigValues(end, "core.key", []));
    const continued = yield* Effect.fromResult(parseGitConfig("[a]\nkey = b\\"));
    const appended = yield* Effect.fromResult(setGitConfigValues(continued, "b.key", ["last"]));

    const bad = yield* Effect.flip(
      setGitConfigValues({ ...empty, text: "[" }, "core.key", ["x"]).pipe(Effect.fromResult)
    );

    assert.strictEqual(same.text, "");
    assert.strictEqual(newSection.text, "[new]\n\tkey = \n");
    assert.strictEqual(noChange.text, original.text);
    assert.strictEqual(removed.text, "[core] \r\n[other]\r\n");
    assert.strictEqual(removedLast.text, "[core]\n");
    assert.strictEqual(appended.text, "[a]\nkey = b\\\n\n[b]\n\tkey = last\n");
    assert.propertyVal(bad, "_tag", "InvalidSyntax");
  })
);

it.effect.each(["\n", "\r\n"])(
  "keeps Git comments and line endings when adding or removing an entry",
  (newline) =>
    Effect.gen(function* () {
      const text = ['[remote "origin"] # header', "  url = x # note", "[a] b = 1", ""].join(
        newline
      );

      const config = yield* Effect.fromResult(parseGitConfig(text));

      const appended = yield* Effect.fromResult(
        setGitConfigValues(config, "remote.origin.url", ["x", "y"])
      );

      const replaced = yield* Effect.fromResult(
        setGitConfigValues(config, "remote.origin.url", ["z", "y"])
      );

      const removed = yield* Effect.fromResult(setGitConfigValues(appended, "a.b", []));

      const onlyHeader = yield* Effect.fromResult(
        parseGitConfig(["[core] # header", ""].join(newline))
      );

      const afterHeader = yield* Effect.fromResult(
        setGitConfigValues(onlyHeader, "core.name", ["x"])
      );

      assert.strictEqual(
        appended.text,
        ['[remote "origin"] # header', "  url = x # note", "\turl = y", "[a] b = 1", ""].join(
          newline
        )
      );
      assert.strictEqual(
        replaced.text,
        ['[remote "origin"] # header', "  url = z # note", "\turl = y", "[a] b = 1", ""].join(
          newline
        )
      );
      assert.strictEqual(
        removed.text,
        ['[remote "origin"] # header', "  url = x # note", "\turl = y", "[a] ", ""].join(newline)
      );
      assert.strictEqual(afterHeader.text, ["[core] # header", "\tname = x", ""].join(newline));
    })
);

it.effect.each(["", "\n", "\r\n"])("appends after a continuation at EOF", (ending) =>
  Effect.gen(function* () {
    const newline = ending === "\r\n" ? "\r\n" : "\n";
    const text = `[core]${newline}name = x\\${ending}`;
    const config = yield* Effect.fromResult(parseGitConfig(text));
    const appended = yield* Effect.fromResult(setGitConfigValues(config, "core.name", ["x", "y"]));
    const replaced = yield* Effect.fromResult(setGitConfigValues(config, "core.name", ["z", "y"]));

    const differentKey = yield* Effect.fromResult(setGitConfigValues(config, "core.other", ["y"]));

    assert.strictEqual(
      appended.text,
      `[core]${newline}name = x\\${newline}${newline}\tname = y${newline}`
    );
    assert.strictEqual(replaced.text, `[core]${newline}name = z${newline}\tname = y${newline}`);
    assert.strictEqual(
      differentKey.text,
      `[core]${newline}name = x\\${newline}${newline}\tother = y${newline}`
    );
  })
);
