import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  TsconfigFields,
  TsconfigJson,
  readTsconfig,
  readTsconfigAs,
  updateTsconfig,
  writeTsconfig,
} from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("tsconfig", (suite) => {
  suite.effect("reads typed compiler options and retains unknown options", () =>
    Effect.gen(function* () {
      const value = {
        extends: ["./base.json", "./node.json"],
        compilerOptions: {
          target: "EsNext",
          paths: { "app/*": ["src/*"] },
          plugins: [{ name: "plugin", settings: { debug: true } }],
          futureFlag: [1],
        },
        references: [{ path: "../project", prepend: true }],
        typeAcquisition: { enable: true, include: ["node"] },
        extra: 4,
      };

      const text = yield* Schema.encodeEffect(Schema.fromJsonString(TsconfigJson))(value);
      const { root } = yield* writeFixture({ "tsconfig.json": text });

      const document = yield* readTsconfig({ from: root });

      assert.deepStrictEqual(document.value, value);
    })
  );

  suite.effect("checks known compiler options or an explicit subset", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "tsconfig.json": '{"extends":"./base.json","compilerOptions":{"strict":"yes"}}',
      });

      const error = yield* Effect.flip(readTsconfig({ from: root }));

      assert.propertyVal(error, "_tag", "InvalidContent");
      assert.include(error.message, '["strict"]');

      const selected = yield* readTsconfigAs(
        TsconfigFields.mapFields((fields) => ({ extends: fields.extends })),
        { from: root }
      );

      assert.deepStrictEqual(selected, { extends: "./base.json" });
    })
  );

  suite.effect("round-trips compiler choices introduced by a newer TypeScript", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "tsconfig.json": '{"compilerOptions":{"target":"es2099","lib":["es2099"]}}',
      });

      const document = yield* readTsconfig({ from: root });
      const saved = yield* writeTsconfig(document);

      const updated = yield* updateTsconfig((value) => ({ ...value, compileOnSave: true }), {
        from: root,
      });

      assert.deepStrictEqual(saved.value, document.value);
      assert.deepStrictEqual(updated.value.compilerOptions, { target: "es2099", lib: ["es2099"] });
    })
  );

  suite.effect("updates and writes the nearest tsconfig", () =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({ "tsconfig.json": '{"extra":4}' });
      const from = path.join(root, "nested");

      yield* updateTsconfig((value) => ({ ...value, include: ["src"] }), { from });

      const document = yield* readTsconfig({ from });

      yield* writeTsconfig({ ...document, value: { ...document.value, compileOnSave: true } });

      const written = yield* fs.readFileString(document.path);

      assert.strictEqual(written, '{"extra":4,"include":["src"],"compileOnSave":true}');
    })
  );
});
