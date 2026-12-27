import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import {
  FileNotFound,
  makePackage,
  readPackage,
  readPackageAs,
  updatePackage,
  writePackage,
} from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("package", (suite) => {
  suite.effect("reads plain JSON with unknown-first key order and recursive exports", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json":
          '{"custom":true,"exports":{".":{"import":["./modern.js",null],"default":"./legacy.js"},"./blocked":null},"name":"demo"}',
      });

      const document = yield* readPackage({ from: root });

      assert.deepStrictEqual(document, {
        path: path.join(root, "package.json"),
        format: "Json",
        text: '{"custom":true,"exports":{".":{"import":["./modern.js",null],"default":"./legacy.js"},"./blocked":null},"name":"demo"}',
        value: {
          custom: true,
          exports: {
            ".": { import: ["./modern.js", null], default: "./legacy.js" },
            "./blocked": null,
          },
          name: "demo",
        },
      });
      assert.deepStrictEqual(Record.keys(document.value), ["custom", "exports", "name"]);
    })
  );

  suite.effect.each([
    ["package.json", '{ // comment\n"name":"demo",\n}\n', "Jsonc"],
    ["package.json5", "{name: 'demo'}", "Json5"],
    ["package.yaml", "name: demo\n", "Yaml"],
  ] as const)("updates %s and preserves comments", ([name, text, format]) =>
    Effect.gen(function* () {
      const { root, fs, path } = yield* writeFixture({ [name]: text });
      const document = yield* readPackage({ from: root });

      assert.deepStrictEqual(document.value, { name: "demo" });
      assert.strictEqual(document.format, format);

      yield* updatePackage((value) => ({ ...value, name: "new" }), { from: root });

      const written = yield* fs.readFileString(path.join(root, name));

      assert.strictEqual(
        written,
        text.replace("demo", "new").replace("{name: 'new'}", '{name: "new"}')
      );
    })
  );

  suite.effect("keeps YAML comments, anchors, folded values and CRLF while editing", () =>
    Effect.gen(function* () {
      const text = [
        "# package",
        "name: demo # name",
        "a: &shared { build: tsc }",
        "scripts: *shared",
        "files:",
        "  - dist # built",
        "  - src # source",
        "description: >",
        "  folded",
        "  text",
        "custom: a long plain value",
        "  on a second line",
        "private: true",
        "",
      ].join("\r\n");

      const { root, fs, path } = yield* writeFixture({ "package.yaml": text });
      const file = path.join(root, "package.yaml");
      yield* updatePackage(
        ({ private: _private, ...value }) => ({
          ...value,
          name: "next",
          files: ["src", "dist", "lib"],
        }),
        { from: root }
      );
      const written = yield* fs.readFileString(file);

      assert.strictEqual(
        written,
        [
          "# package",
          "name: next # name",
          "a: &shared { build: tsc }",
          "scripts: *shared",
          "files:",
          "  - src # source",
          "  - dist # built",
          "  - lib",
          "description: >",
          "  folded",
          "  text",
          "custom: a long plain value",
          "  on a second line",
          "",
        ].join("\r\n")
      );
    })
  );

  suite.effect("writes a new package in block YAML style", () =>
    Effect.gen(function* () {
      const { root, fs, path } = yield* writeFixture({ marker: "" });
      const file = path.join(root, "package.yaml");

      yield* writePackage(makePackage(file, { name: "demo" }));

      const written = yield* fs.readFileString(file);

      assert.strictEqual(written, "name: demo\n");
    })
  );

  suite.effect("requires all named fields and reports every missing one", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "package.json": '{"name":"demo"}' });
      const found = yield* readPackage({ from: root, require: ["name"] });
      const one = yield* Effect.flip(readPackage({ from: root, require: ["version"] }));
      const two = yield* Effect.flip(readPackage({ from: root, require: ["version", "license"] }));

      assert.deepStrictEqual(found.value, { name: "demo" });
      assert.propertyVal(one, "_tag", "InvalidContent");
      assert.propertyVal(two, "_tag", "InvalidContent");
      assert.include(one.message, 'at ["version"]');
      assert.include(two.message, 'at ["version"]\nMissing key\n  at ["license"]');
    })
  );

  suite.effect("reports a missing package file by tag", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "node_modules/marker": "" });
      const error = yield* Effect.flip(readPackage({ from: `${root}/node_modules` }));

      assert.propertyVal(error, "_tag", "FileNotFound");
      assert.include(
        error.message,
        FileNotFound.make({
          from: `${root}/node_modules`,
          names: ["package.json", "package.json5", "package.yaml"],
        }).message
      );
    })
  );

  suite.effect("reports invalid syntax by tag", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "package.json": '{"name":' });
      const error = yield* Effect.flip(readPackage({ from: root }));

      assert.propertyVal(error, "_tag", "InvalidSyntax");
      assert.include(error.message, "package.json");
    })
  );

  suite.effect(
    "reports both invalid fields while a caller schema can read only what it needs",
    () =>
      Effect.gen(function* () {
        const { root } = yield* writeFixture({
          "package.json": '{"name":17,"private":"yes","custom":true}',
        });

        const error = yield* Effect.flip(readPackage({ from: root }));

        assert.propertyVal(error, "_tag", "InvalidContent");
        assert.include(error.message, '["name"]');
        assert.include(error.message, '["private"]');

        const selected = yield* readPackageAs(Schema.Struct({ custom: Schema.Boolean }), {
          from: root,
        });

        assert.deepStrictEqual(selected, { custom: true });
      })
  );

  suite.effect.each([
    [
      '{\r\n\t"custom": true,\r\n\t"name": "demo"\r\n}',
      '{\r\n\t"custom": true,\r\n\t"name": "new"\r\n}',
    ],
    [
      '{\n    "custom": true,\n    "name": "demo"\n}\n',
      '{\n    "custom": true,\n    "name": "new"\n}\n',
    ],
    ['{"custom":true,"name":"demo"}', '{"custom":true,"name":"new"}'],
  ] as const)("updates plain JSON with its original layout and key order (%j)", ([before, after]) =>
    Effect.gen(function* () {
      const { root, fs, path } = yield* writeFixture({ "package.json": before });

      yield* updatePackage((value) => ({ ...value, name: "new" }), { from: root });

      const written = yield* fs.readFileString(path.join(root, "package.json"));

      assert.strictEqual(written, after);
    })
  );

  suite.effect("rejects an invalid runtime value before writing bytes", () =>
    Effect.gen(function* () {
      const original = '{"name":"demo"}';
      const { root, fs } = yield* writeFixture({ "package.json": original });
      const document = yield* readPackage({ from: root });
      const copy = { ...document.value };
      const value = Object.assign(copy, { name: 3 });
      const error = yield* Effect.flip(writePackage({ ...document, value }));

      assert.propertyVal(error, "_tag", "InvalidContent");
      assert.include(error.message, '["name"]');
      const written = yield* fs.readFileString(document.path);

      assert.strictEqual(written, original);
    })
  );
});

it.layer(NodeServices.layer)("package edits", (suite) => {
  suite.effect("reorders YAML keys, edits nested comments in place, and writes new keys", () =>
    Effect.gen(function* () {
      const text = "name: demo\nscripts:\n  test: old # command\n";
      const { root, path, fs } = yield* writeFixture({ "package.yaml": text });
      yield* updatePackage(
        (value) => ({
          scripts: { ...value.scripts, test: "new" },
          name: value.name ?? "",
          private: true,
        }),
        { from: root }
      );
      const result = yield* fs.readFileString(path.join(root, "package.yaml"));

      assert.strictEqual(result, "scripts:\n  test: new # command\nname: demo\nprivate: true\n");
    })
  );

  suite.effect("refuses a change to an anchor when it would also change an untouched alias", () =>
    Effect.gen(function* () {
      const text = "scripts: &scripts\n  build: tsc\ncustom: *scripts\n";
      const { root, path, fs } = yield* writeFixture({ "package.yaml": text });

      const error = yield* Effect.flip(
        updatePackage(
          (value) => ({
            ...value,
            scripts: { build: "vite" },
          }),
          { from: root }
        )
      );

      const missingAnchor = yield* Effect.flip(
        updatePackage(({ scripts: _scripts, ...value }) => value, { from: root })
      );

      const result = yield* fs.readFileString(path.join(root, "package.yaml"));

      assert.propertyVal(error, "_tag", "UnsafeWrite");
      assert.propertyVal(missingAnchor, "_tag", "UnsafeWrite");
      assert.strictEqual(result, text);
    })
  );

  suite.effect("writes a new JSON5 file with JSON-compatible text", () =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({ marker: "" });
      const packagePath = path.join(root, "package.json5");
      yield* writePackage(makePackage(packagePath, { name: "new" }));
      const result = yield* fs.readFileString(packagePath);

      assert.strictEqual(result, '{\n  "name": "new"\n}\n');
    })
  );
});

it.layer(NodeServices.layer)("YAML source layout", (suite) => {
  suite.effect("keeps a multiline value when its key changes column in the rendered text", () =>
    Effect.gen(function* () {
      const text = "description:   >\n  folded\n  text\nname: demo\n";
      const { root } = yield* writeFixture({ "package.yaml": text });
      yield* updatePackage((value) => ({ ...value, name: "new" }), { from: root });

      const { value } = yield* readPackage({ from: root });

      assert.deepStrictEqual(value, { description: "folded text\n", name: "new" });
    })
  );
});

it.layer(NodeServices.layer)("unchanged package files", (suite) => {
  suite.effect.each([
    ["package.json", '{\r\n  "name": "demo"\r\n}\r\n'],
    ["package.json", '{ // comment\n"name":"demo",\n}'],
    ["package.json5", "{ name:'demo', }"],
    ["package.yaml", 'name:    demo # comment\ncustom: {"key":1}'],
  ] as const)("writes %s byte for byte when its value is unchanged", ([file, text]) =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({ [file]: text });
      yield* updatePackage((value) => ({ ...value }), { from: root });
      const written = yield* fs.readFileString(path.join(root, file));

      assert.strictEqual(written, text);
    })
  );
});
