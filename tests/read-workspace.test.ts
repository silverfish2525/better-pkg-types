import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import * as Pkg from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("workspace definitions", (suite) => {
  suite.effect.each([
    ["pnpm-workspace.yaml", "packages: ['apps/*/']", "Pnpm"],
    ["package.json", '{"workspaces":["apps/web"]}', "Npm"],
    ["lerna.json", '{"packages":["apps/*"]}', "Lerna"],
    ["rush.json", '{"projects":[{"projectFolder":"apps/web"}]}', "Rush"],
    ["deno.jsonc", '{"workspace":{"members":["apps/*"]},}', "Deno"],
    ["deno.json", '{"workspace":["apps/*"]}', "Deno"],
  ] as const)("reads %s", ([file, text, manager]) =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        [file]: text,
        "apps/web/package.json": '{"name":"web"}',
      });

      const from = path.join(root, "apps/web/package.json");
      const found = yield* Pkg.readWorkspace({ from });
      const packages = yield* Pkg.readWorkspacePackages({ from });

      assert.strictEqual(Option.getOrUndefined(found)?.file, path.join(root, file));
      assert.strictEqual(Option.getOrUndefined(found)?.manager, manager);
      assert.include(
        packages.map((pkg) => pkg.path),
        from
      );
    })
  );

  suite.effect.each([
    ["", "Npm"],
    ["yarn.lock", "Yarn"],
    ["bun.lock", "Bun"],
    ["bun.lockb", "Bun"],
  ] as const)("infers manager from lockfile %s", ([lockfile, manager]) =>
    Effect.gen(function* () {
      const { root, fs, path } = yield* writeFixture({
        "package.json": '{"workspaces":{"packages":[]}}',
      });

      if (lockfile !== "") {
        yield* fs.writeFileString(path.join(root, lockfile), "");
      }

      const found = yield* Pkg.readWorkspace({ from: root });

      assert.strictEqual(Option.getOrUndefined(found)?.manager, manager);
    })
  );

  suite.effect("uses the nearest matching definition and prefers pnpm in the same directory", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json":
          '{"name":"outer","workspaces":["nested/apps/*"],"packageManager":"yarn@4.0.0"}',
        "bun.lock": "",
        "nested/pnpm-workspace.yaml": "packages: [libs/*, '!libs/excluded']",
        "nested/package.json": '{"name":"inner","workspaces":["libs/*","covered/*"]}',
        "nested/apps/web/package.json": '{"name":"web"}',
        "nested/libs/good/package.json": '{"name":"good"}',
        "nested/libs/excluded/package.json": '{"name":"excluded"}',
        "nested/covered/member/package.json": '{"name":"covered"}',
      });

      const inner = yield* Pkg.readWorkspace({ from: path.join(root, "nested/libs/good") });
      const outer = yield* Pkg.readWorkspace({ from: path.join(root, "nested/apps/web") });
      const fallback = yield* Pkg.readWorkspace({ from: path.join(root, "nested/covered/member") });

      assert.strictEqual(Option.getOrUndefined(inner)?.manager, "Pnpm");
      assert.strictEqual(Option.getOrUndefined(outer)?.manager, "Yarn");
      assert.strictEqual(Option.getOrUndefined(fallback)?.manager, "Npm");
    })
  );

  suite.effect("reads the root first and excludes node_modules and test subtrees", () =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "pnpm-workspace.yaml": "packages: ['.', 'packages/**', '!**/test/**', '../outside']",
        "package.json": '{"name":"root"}',
        "packages/package.json": '{"name":"packages"}',
        "packages/a/package.yaml": "name: a\nversion: 1.0.0",
        "packages/b/package.json5":
          "{name: 'b', version: 4, exports: 3, dependencies: {a: '*', bad: 3}, peerDependencies: false}",
        "packages/b/test/hidden/package.json": '{"name":"test"}',
        "packages/node_modules/hidden/package.json": '{"name":"installed"}',
        "packages/b/test/package.json": '{"name":"excluded"}',
        "packages/empty/file": "",
      });

      const packages = yield* Pkg.readWorkspacePackages({ from: root });

      assert.deepStrictEqual(
        packages.map((pkg) => Option.getOrUndefined(pkg.name)),
        ["root", "a", "b", "packages"]
      );
      assert.deepStrictEqual(packages[2]?.dependencies, { dependencies: { a: "*" } });
      assert.deepStrictEqual(packages[2]?.version, Option.none());
    })
  );

  suite.effect("reads named Deno members and skips a config with no name", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "deno.json": '{"workspace":["members/*"]}',
        "members/a/deno.jsonc": '{"name":"@scope/a",}',
        "members/b/deno.json": "{}",
        "members/c/file": "",
      });

      const packages = yield* Pkg.readWorkspacePackages({ from: root });
      const named = yield* Pkg.readWorkspace({ from: path.join(root, "members/a") });
      const unnamed = yield* Pkg.readWorkspace({ from: path.join(root, "members/b") });
      const empty = yield* Pkg.readWorkspace({ from: path.join(root, "members/c") });

      assert.isTrue(Option.isSome(named));
      assert.deepStrictEqual(unnamed, Option.none());
      assert.strictEqual(Option.getOrUndefined(empty)?.directory, root);

      assert.deepStrictEqual(
        packages.map((pkg) => Option.getOrUndefined(pkg.name)),
        ["@scope/a"]
      );
    })
  );

  suite.effect(
    "returns no workspace for a package excluded by the patterns or for tool markers alone",
    () =>
      Effect.gen(function* () {
        const { root, path } = yield* writeFixture({
          "node_modules/boundary/package.json": '{"workspaces":["apps/*"]}',
          "node_modules/boundary/libs/standalone/package.json": '{"name":"standalone"}',
          "node_modules/boundary/libs/standalone/turbo.json": "{}",
          "node_modules/boundary/libs/standalone/nx.json": "{}",
        });

        const from = path.join(root, "node_modules/boundary/libs/standalone");

        const found = yield* Pkg.readWorkspace({ from });

        assert.deepStrictEqual(found, Option.none());

        const packages = yield* Effect.flip(Pkg.readWorkspacePackages({ from }));
        const graph = yield* Effect.flip(Pkg.readWorkspaceGraph({ from }));

        assert.propertyVal(packages, "_tag", "FileNotFound");
        assert.propertyVal(graph, "_tag", "FileNotFound");
      })
  );

  suite.effect.each(["packages/a/src", "packages"])("finds a workspace from %s", (start) =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json": '{"name":"root","workspaces":["packages/*"]}',
        "packages/a/package.json": '{"name":"a"}',
        "packages/a/src/index.ts": "",
      });

      const from = path.join(root, start);
      const found = yield* Pkg.readWorkspace({ from });
      const packages = yield* Pkg.readWorkspacePackages({ from });
      const graph = yield* Pkg.readWorkspaceGraph({ from });

      assert.strictEqual(Option.getOrUndefined(found)?.directory, root);
      assert.deepStrictEqual(
        packages.map((pkg) => Option.getOrUndefined(pkg.name)),
        ["root", "a"]
      );
      assert.deepStrictEqual(graph.order, Result.succeed(["a", "root"]));
    })
  );

  suite.effect.each(["other/src", "packages/a/node_modules/installed/src"])(
    "rejects starts outside the workspace from %s",
    (start) =>
      Effect.gen(function* () {
        const { root, path } = yield* writeFixture({
          "package.json": '{"name":"root","workspaces":["packages/*"]}',
          "packages/a/package.json": '{"name":"a"}',
          "packages/a/node_modules/installed/package.json":
            '{"name":"installed","workspaces":["src"]}',
          "packages/a/node_modules/installed/src/index.ts": "",
          "other/package.json": '{"name":"other"}',
          "other/src/index.ts": "",
        });

        const from = path.join(root, start);
        const found = yield* Pkg.readWorkspace({ from });
        const packages = yield* Effect.flip(Pkg.readWorkspacePackages({ from }));
        const graph = yield* Effect.flip(Pkg.readWorkspaceGraph({ from }));

        assert.deepStrictEqual(found, Option.none());
        assert.propertyVal(packages, "_tag", "FileNotFound");
        assert.propertyVal(graph, "_tag", "FileNotFound");
      })
  );

  suite.effect("reports the file where a package manifest has invalid syntax", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json": '{"workspaces":["packages/*"]}',
        "packages/bad/package.json": "{",
      });

      const failure = yield* Effect.flip(Pkg.readWorkspacePackages({ from: root }));

      assert.propertyVal(failure, "_tag", "InvalidSyntax");
      assert.propertyVal(failure, "path", path.join(root, "packages/bad/package.json"));
    })
  );

  suite.effect(
    "lists sorted direct links, resolves workspace aliases and uses a deterministic dependency-first order",
    () =>
      Effect.gen(function* () {
        const { root } = yield* writeFixture({
          "package.json": '{"workspaces":["packages/*"]}',
          "packages/z/package.json":
            '{"name":"z","dependencies":{"z":"workspace:*","alias":"workspace:@scope/a@*","b":"*"},"devDependencies":{"duplicate":"workspace:../a","unrelated":"npm:c@1"},"optionalDependencies":{"missing":"workspace:*"},"peerDependencies":{"b":"workspace:^"}}',
          "packages/a/package.json": '{"name":"@scope/a"}',
          "packages/b/package.json": '{"name":"b","dependencies":{"@scope/a":"0.0.0"}}',
          "packages/c/package.json": '{"name":"c"}',
          "packages/aa/package.json": '{"name":"aa","dependencies":{"b":"workspace:*"}}',
        });

        const graph = yield* Pkg.readWorkspaceGraph({ from: root });

        assert.deepStrictEqual(graph.dependenciesOf("z"), Option.some(["@scope/a", "b"]));
        assert.deepStrictEqual(graph.dependentsOf("b"), Option.some(["aa", "z"]));
        assert.deepStrictEqual(graph.dependenciesOf("c"), Option.some([]));
        assert.deepStrictEqual(graph.dependentsOf("c"), Option.some([]));
        assert.deepStrictEqual(graph.dependenciesOf("missing"), Option.none());
        assert.deepStrictEqual(graph.dependentsOf("missing"), Option.none());
        assert.deepStrictEqual(graph.order, Result.succeed(["@scope/a", "c", "b", "aa", "z"]));
      })
  );

  suite.effect("reports duplicate names with both paths", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json": '{"name":"a","workspaces":["packages/*"]}',
        "packages/a/package.json": '{"name":"a"}',
      });

      const failure = yield* Effect.flip(Pkg.readWorkspaceGraph({ from: root }));

      assert.propertyVal(failure, "_tag", "DuplicatePackage");
      assert.propertyVal(failure, "name", "DuplicatePackage");
      assert.propertyVal(failure, "packageName", "a");
      assert.include(failure.message, 'Workspace package "a"');
      assert.deepPropertyVal(failure, "paths", [
        path.join(root, "package.json"),
        path.join(root, "packages/a/package.json"),
      ]);
    })
  );

  suite.effect.each([
    ['{"name":"b","dependencies":{"a":"workspace:*"}}', ["a", "b", "a"]],
    ['{"name":"b","dependencies":{"c":"workspace:*"}}', ["a", "b", "c", "a"]],
  ] as const)("returns the cycle in dependency order (%s)", ([b, cycle]) =>
    Effect.gen(function* () {
      const { root } = yield* writeFixture({
        "package.json": '{"workspaces":["packages/*"]}',
        "packages/1/package.json": '{"name":"0","dependencies":{"b":"*"}}',
        "packages/a/package.json": '{"name":"a","dependencies":{"b":"*"}}',
        "packages/b/package.json": b,
        "packages/c/package.json": '{"name":"c","dependencies":{"a":"*"}}',
      });

      const graph = yield* Pkg.readWorkspaceGraph({ from: root });

      assert.deepStrictEqual(
        graph.order,
        Result.fail(
          Pkg.WorkspaceCycle.make({
            names: cycle,
          })
        )
      );
    })
  );
});
