import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Pkg from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("file edits", (suite) => {
  suite.effect("refuses stale documents and returns reusable snapshots", () =>
    Effect.gen(function* () {
      const { root, fs, path } = yield* writeFixture({ "package.json": "{}" });
      const doc = yield* Pkg.readPackage({ from: root });
      yield* fs.writeFileString(doc.path, "{ }");
      const error = yield* Effect.flip(Pkg.writePackage(doc));
      assert.propertyVal(error, "_tag", "FileChanged");
      assert.include(error.message, "read it again");
      const original = yield* fs.readFileString(doc.path);
      assert.strictEqual(original, "{ }");
      const fresh = Pkg.makeTsconfig(path.join(root, "tsconfig.json"), {});
      const saved = yield* Pkg.writeTsconfig(fresh);
      const exists = yield* Effect.flip(Pkg.writeTsconfig(fresh));

      assert.propertyVal(exists, "_tag", "FileChanged");
      const next = yield* Pkg.writeTsconfig({ ...saved, value: { files: [] } });
      const written = yield* fs.readFileString(next.path);
      assert.strictEqual(next.text, written);
      yield* fs.remove(next.path);
      const deleted = yield* Effect.flip(Pkg.writeTsconfig(next));

      assert.propertyVal(deleted, "_tag", "FileChanged");
    })
  );

  for (const [name, input] of [
    ["package.json", "{}"],
    ["package.yaml", "name: a\n"],
  ] as const) {
    suite.effect(`keeps the BOM in ${name}`, () =>
      Effect.gen(function* () {
        const { root, fs, path } = yield* writeFixture({ [name]: `\uFEFF${input}` });
        const doc = yield* Pkg.updatePackage((v) => ({ ...v, name: "b" }), { from: root });
        assert.strictEqual((yield* fs.readFile(path.join(root, name)))[0], 239);
        assert.strictEqual(doc.format, name === "package.json" ? "Json" : "Yaml");
        assert.isTrue(doc.text.startsWith("\uFEFF"));
      })
    );
  }

  suite.effect("keeps the git BOM and detects stale edits", () =>
    Effect.gen(function* () {
      const { root, fs } = yield* writeFixture({ ".git/config": "\uFEFF[a]\nb=1\n" });
      const config = yield* Pkg.readGitConfig({ from: root });
      assert.isTrue(config.text.startsWith("\uFEFF"));
      const changed = yield* Effect.fromResult(Pkg.setGitConfigValues(config, "a.b", ["2"]));
      const saved = yield* Pkg.writeGitConfig(changed);
      assert.strictEqual(saved.source, "\uFEFF[a]\nb = 2\n");
      assert.strictEqual((yield* fs.readFile(config.path))[0], 239);
      const stale = yield* Effect.flip(Pkg.writeGitConfig(config));

      assert.propertyVal(stale, "_tag", "FileChanged");
      yield* Pkg.writeGitConfig(saved);
    })
  );
  suite.effect("refuses a package config symlink outside the package", () =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({
        "tsconfig.json": '{"extends":"pkg"}',
        "node_modules/pkg/package.json": '{"tsconfig":"linked.json"}',
        "outside.json": "{}",
      });

      yield* fs.symlink(
        path.join(root, "outside.json"),
        path.join(root, "node_modules/pkg/linked.json")
      );
      const failure = yield* Effect.flip(Pkg.resolveTsconfig({ from: root }));
      assert.propertyVal(failure, "_tag", "FileNotFound");
    })
  );

  suite.effect("refuses to replace a deeply nested original with a shallow value", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "tsconfig.json": `{"x":${"[".repeat(100)}${"]".repeat(100)}}`,
      });

      const failure = yield* Effect.flip(Pkg.updateTsconfig(() => ({}), { from: root }));
      assert.propertyVal(failure, "_tag", "UnsafeWrite");
    })
  );

  suite.effect("reports recursion errors in a supplied schema", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "package.json": `{"x":${"[".repeat(2000)}${"]".repeat(2000)}}`,
      });

      const failure = yield* Effect.flip(Pkg.readPackageAs(Pkg.ImportTarget, { from: root }));
      assert.propertyVal(failure, "_tag", "InvalidSyntax");
    })
  );

  suite.effect("rejects a deeply nested top-level array before checking fields", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "tsconfig.json": "[".repeat(200_000) + "]".repeat(200_000),
      });

      const failure = yield* Effect.flip(Pkg.readTsconfig({ from: root }));
      assert.propertyVal(failure, "_tag", "InvalidSyntax");
    })
  );

  suite.effect("resolves project references", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "tsconfig.json": '{"references":[{"path":"./sub"}]}',
      });

      assert.deepStrictEqual((yield* Pkg.resolveTsconfig({ from: root })).value.references, [
        { path: path.join(root, "sub") },
      ]);
    })
  );
  suite.effect("resolves repeated bases once", () =>
    Effect.gen(function* () {
      const { root, path, fs } = yield* writeFixture({});

      const names = Array.from({ length: 40 }, (_, i) =>
        i === 0 ? "tsconfig.json" : `c${i}.json`
      );

      for (const [i, name] of names.entries()) {
        yield* fs.writeFileString(
          path.join(root, name),
          i === 39 ? "{}" : `{"extends":["./c${i + 1}","./c${i + 1}"]}`
        );
      }

      const resolved = yield* Pkg.resolveTsconfig({ from: root }).pipe(Effect.timeout("1 second"));
      assert.deepStrictEqual(
        resolved.files,
        names.toReversed().map((name) => path.join(root, name))
      );
    })
  );

  for (const [depth, tag] of [
    [2000, "UnsafeWrite"],
    [200_000, "InvalidSyntax"],
  ] as const) {
    suite.effect(`reports ${tag} for ${depth} nested arrays`, () =>
      Effect.gen(function* () {
        const { root } = yield* writeFixture({
          "package.json": `{"x":${"[".repeat(depth)}${"]".repeat(depth)}}`,
        });

        const read = Pkg.readPackage({ from: root });

        const failure = yield* Effect.flip(
          depth === 2000 ? Pkg.updatePackage((v) => ({ ...v, name: "a" }), { from: root }) : read
        );

        assert.propertyVal(failure, "_tag", tag);
      })
    );
  }

  for (const [specifier, manifest, expected] of [
    ["pkg/a.json", '{"exports":{"./*.json":"./base.json","./*":"./wrong.json"}}', "base.json"],
    ["pkg/a.json", '{"exports":{"./a.json":"./base.json","./*.json":"./wrong.json"}}', "base.json"],
    ["pkg", '{"tsconfig":"base"}', "base.json"],
    ["pkg", '{"tsconfig":"sub"}', "sub/tsconfig.json"],
    ["pkg", '{"tsconfig":"missing"}', "tsconfig.json"],
    ["pkg", '{"tsconfig":"../outside.json"}', undefined],
    ["pkg", '{"exports":"../outside.json"}', undefined],
    ["pkg", '{"exports":"./../outside.json"}', undefined],
    ["pkg", '{"exports":"./%2e%2e/x"}', undefined],
    ["pkg", '{"exports":"./node_modules/x"}', undefined],
    ["pkg/../x", '{"exports":{"./*":"./base.json"}}', undefined],
  ] as const) {
    suite.effect(`resolves ${specifier} with ${manifest}`, () =>
      Effect.gen(function* () {
        const { root, path, fs } = yield* writeFixture({
          "tsconfig.json": `{"extends":"${specifier}"}`,
          "node_modules/pkg/package.json": manifest,
          "node_modules/pkg/base.json": "{}",
          "node_modules/pkg/base": "{}",
          "node_modules/pkg/wrong.json": "{}",
          "node_modules/pkg/sub/tsconfig.json": "{}",
          "node_modules/outside.json": "{}",
          "node_modules/pkg/%2e%2e/x": "{}",
          "node_modules/pkg/node_modules/x": "{}",
        });

        if (expected === "tsconfig.json") {
          yield* fs.writeFileString(path.join(root, "node_modules/pkg/tsconfig.json"), "{}");
        }

        const resolved = Pkg.resolveTsconfig({ from: root });

        if (expected === undefined) {
          const blocked = yield* Effect.flip(resolved);

          assert.propertyVal(blocked, "_tag", "FileNotFound");
        } else {
          assert.strictEqual(
            (yield* resolved).files[0],
            path.join(root, "node_modules/pkg", expected)
          );
        }
      })
    );
  }
});

it.effect("checks entire semantic versions", () =>
  Effect.sync(() => {
    for (const version of ["1.2.3 junk", "1.2.3.4", "01.2.3", "1.2.3-01", "1.2.3-x..y", "1.2.3+"]) {
      assert.isFalse(Schema.is(Pkg.Version)(version));
      assert.isFalse(Schema.is(Pkg.PackageJson)({ packageManager: `pnpm@${version}` }));
    }

    for (const version of ["1.2.3", "1.2.3-beta.1", "1.2.3-0.3.7+build.5", "1.2.3+sha512.abc123"]) {
      assert.isTrue(Schema.is(Pkg.Version)(version));
      assert.isTrue(Schema.is(Pkg.PackageJson)({ packageManager: `pnpm@${version}` }));
    }
  })
);

it.effect("preserves Git value whitespace as Git does", () =>
  Effect.gen(function* () {
    for (const space of ["\u00A0", "\f", "\v"]) {
      const value = `${space}x${space}`;
      const config = yield* Effect.fromResult(Pkg.parseGitConfig(`[a]\nb=${value}\n`));
      assert.strictEqual(config.entries[0]?.value, value);
      const next = yield* Effect.fromResult(Pkg.setGitConfigValues(config, "a.c", [value]));
      assert.include(next.text, `c = ${value}\n`);
    }
  })
);

it.effect("refuses NUL in Git keys and values", () =>
  Effect.gen(function* () {
    const config = yield* Effect.fromResult(Pkg.parseGitConfig(""));

    const badValue = yield* Pkg.setGitConfigValues(config, "a.b", ["x\0y"]).pipe(
      Effect.fromResult,
      Effect.flip
    );

    const badKey = yield* Pkg.setGitConfigValues(config, "a.x\0y.b", ["ok"]).pipe(
      Effect.fromResult,
      Effect.flip
    );

    assert.propertyVal(badValue, "_tag", "UnsafeWrite");
    assert.propertyVal(badKey, "_tag", "InvalidGitKey");
  })
);

describe("versions", () => {
  it("refuses a hostile version without backtracking", () => {
    const hostile = `0.0.0-0.${"--.".repeat(20_000)}!`;

    assert.isFalse(Schema.is(Pkg.Version)(hostile));
  });
});
