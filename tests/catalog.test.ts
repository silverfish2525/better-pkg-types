import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import * as Pkg from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("workspace catalogs", (suite) => {
  suite.effect("reads pnpm catalogs from a workspace member", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "pnpm-workspace.yaml":
          "packages: [packages/*]\ncatalogs:\n  default: {foo: '^1.2.3'}\n  alt: {bar: '~2.3.4'}",
        "packages/one/package.json": "{}",
      });

      const catalogs = yield* Pkg.readCatalogs({ from: path.join(root, "packages/one") });

      assert.deepStrictEqual(catalogs, {
        default: { foo: "^1.2.3" },
        named: { alt: { bar: "~2.3.4" } },
      });
      assert.deepStrictEqual(
        Pkg.resolveCatalogRange(catalogs, { name: "foo", range: "catalog:" }),
        Result.succeed("^1.2.3")
      );
      assert.deepStrictEqual(
        Pkg.resolveCatalogRange(catalogs, { name: "foo", range: "catalog:default" }),
        Result.succeed("^1.2.3")
      );
      assert.deepStrictEqual(
        Pkg.resolveCatalogRange({ name: "bar", range: "catalog: alt " })(catalogs),
        Result.succeed("~2.3.4")
      );
      assert.deepStrictEqual(
        Pkg.resolveCatalogRange(catalogs, { name: "foo", range: "catalog:absent" }),
        Result.fail(Pkg.MissingCatalogEntry.make({ catalog: "absent", packageName: "foo" }))
      );
      assert.deepStrictEqual(
        Pkg.resolveCatalogRange(catalogs, { name: "bar", range: "catalog:" }),
        Result.fail(Pkg.MissingCatalogEntry.make({ catalog: "default", packageName: "bar" }))
      );
    })
  );

  suite.effect("rejects two pnpm default catalogs", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "pnpm-workspace.yaml": "packages: []\ncatalog: {}\ncatalogs: { default: {} }",
      });

      const error = yield* Effect.flip(Pkg.readCatalogs({ from: root }));

      assert.propertyVal(error, "_tag", "InvalidContent");
      assert.propertyVal(error, "path", path.join(root, "pnpm-workspace.yaml"));
    })
  );

  suite.effect.each([
    [
      '{"packageManager":"bun@1.3.0","catalog":{"top":"1"},"workspaces":{"packages":[],"catalog":{"nested":"2"}}}',
      "nested",
      "2",
    ],
    ['{"packageManager":"bun@1.3.0","catalog":{"top":"1"},"workspaces":[]}', "top", "1"],
  ] as const)("reads Bun catalogs from %s", ([manifest, name, range]) =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "package.json": manifest });

      const { default: entries } = yield* Pkg.readCatalogs({ from: root });

      assert.deepStrictEqual(entries, { [name]: range });
    })
  );

  suite.effect("reads Yarn catalogs", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "package.json": '{"packageManager":"yarn@4.10.0","workspaces":[]}',
        ".yarnrc.yml": "catalog: {foo: '^1'}\ncatalogs: {test: {bar: '^2'}}",
      });

      const catalogs = yield* Pkg.readCatalogs({ from: root });

      assert.deepStrictEqual(catalogs, { default: { foo: "^1" }, named: { test: { bar: "^2" } } });
    })
  );

  suite.effect.each([
    '{"workspaces":[]}',
    '{"packageManager":"yarn@4.10.0","workspaces":[]}',
    '{"packageManager":"pnpm@12.30.1","workspaces":[]}',
  ])("returns empty catalogs for a workspace without a catalog file (%s)", (manifest) =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "package.json": manifest });

      const catalogs = yield* Pkg.readCatalogs({ from: root });

      assert.deepStrictEqual(catalogs, { default: {}, named: {} });
    })
  );

  suite.effect("fails outside any workspace", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({ "package.json": "{}" });

      const error = yield* Effect.flip(Pkg.readCatalogs({ from: root }));

      assert.propertyVal(error, "_tag", "FileNotFound");
    })
  );
});
