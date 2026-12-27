import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { findInstalledPackage } from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("installed packages", (suite) => {
  suite.effect("finds the nearest nested package and walks up to find a scoped package", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "node_modules/dep/package.json": "{}",
        "node_modules/@scope/lib/package.json": "{}",
        "node_modules/outer/node_modules/dep/package.json": "{}",
        "node_modules/outer/src/marker": "",
      });

      const options = { from: path.join(root, "node_modules/outer/src") };
      const nested = yield* findInstalledPackage("dep", options);
      const scoped = yield* findInstalledPackage("@scope/lib", options);
      const relative = yield* findInstalledPackage("../x", options);
      const missing = yield* findInstalledPackage("missing", options);

      assert.deepStrictEqual(
        nested,
        Option.some(path.join(root, "node_modules/outer/node_modules/dep/package.json"))
      );
      assert.deepStrictEqual(
        scoped,
        Option.some(path.join(root, "node_modules/@scope/lib/package.json"))
      );
      assert.deepStrictEqual(relative, Option.none());
      assert.deepStrictEqual(missing, Option.none());
    })
  );
});
