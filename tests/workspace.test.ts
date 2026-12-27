import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { findLockfile, findWorkspace } from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("workspace", (suite) => {
  suite.effect.each([
    ["pnpm-workspace.yaml", "WorkspaceFile"],
    [".git/config", "Git"],
    [".git", "Git"],
    ["bun.lockb", "Lockfile"],
    ["package.json5", "PackageFile"],
  ] as const)("finds the workspace marked by %s", ([name, marker]) =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        [`node_modules/project/${name}`]: "",
        "node_modules/project/sub/file": "",
      });

      const directory = path.join(root, "node_modules/project");

      const workspace = yield* findWorkspace({ from: path.join(directory, "sub") });

      assert.deepStrictEqual(workspace, Option.some({ directory, marker }));
    })
  );

  suite.effect("prefers the furthest workspace file to nearer git metadata and lockfiles", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "node_modules/pnpm-workspace.yaml": "",
        "node_modules/project/turbo.json": "",
        "node_modules/project/sub/.git": "gitdir: ../worktree",
        "node_modules/project/sub/pnpm-lock.yaml": "",
      });

      const workspace = yield* findWorkspace({ from: path.join(root, "node_modules/project/sub") });

      assert.deepStrictEqual(
        workspace,
        Option.some({
          directory: path.join(root, "node_modules"),
          marker: "WorkspaceFile",
        })
      );
    })
  );

  suite.effect("finds the nearest lockfile but uses the furthest for the workspace", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "node_modules/deno.lock": "",
        "node_modules/sub/yarn.lock": "",
        "node_modules/package.json": "{}",
      });

      const from = path.join(root, "node_modules/sub");

      const lockfile = yield* findLockfile({ from });

      assert.deepStrictEqual(lockfile, Option.some(path.join(from, "yarn.lock")));
      const workspace = yield* findWorkspace({ from });

      assert.deepStrictEqual(
        workspace,
        Option.some({ directory: path.dirname(from), marker: "Lockfile" })
      );
    })
  );

  suite.effect("returns none without any workspace marker or lockfile", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({ "node_modules/sub/file": "" });
      const from = path.join(root, "node_modules/sub");

      const workspace = yield* findWorkspace({ from });

      assert.deepStrictEqual(workspace, Option.none());
      const lockfile = yield* findLockfile({ from });

      assert.deepStrictEqual(lockfile, Option.none());
    })
  );
});
