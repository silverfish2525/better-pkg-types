import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";

import { findFurthestFile, findNearestFile, readPackage } from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("find", (suite) => {
  suite.effect(
    "searches nearest and furthest directories and prefers the first name within a directory",
    () =>
      Effect.gen(function* () {
        const { root, path } = yield* writeFixture({ first: "", second: "", "sub/second": "" });
        const from = path.join(root, "sub");

        const nearest = yield* findNearestFile(["first", "second"], { from });

        assert.deepStrictEqual(nearest, Option.some(path.join(from, "second")));
        const furthest = yield* findFurthestFile(["first", "second"], { from });

        assert.deepStrictEqual(furthest, Option.some(path.join(root, "first")));
      })
  );

  suite.effect("starts at a file, missing directory, file URL, or relative path", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({ marker: "", "sub/file": "" });
      const file = path.join(root, "sub/file");
      const url = yield* path.toFileUrl(file);
      const expected = Option.some(path.join(root, "marker"));

      for (const from of [file, path.join(root, "missing"), url, path.relative(".", file)]) {
        const found = yield* findNearestFile(["marker"], { from });

        assert.deepStrictEqual(found, expected);
      }

      const fromMarker = yield* findNearestFile(["marker"], { from: path.join(root, "marker") });

      assert.deepStrictEqual(fromMarker, expected);
    })
  );

  suite.effect("uses the starting file when its name matches", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({ first: "", second: "" });

      const found = yield* findNearestFile(["first", "second"], {
        from: path.join(root, "second"),
      });

      assert.deepStrictEqual(found, Option.some(path.join(root, "second")));
    })
  );

  suite.effect("stops at the innermost node_modules in nested installations", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        outside: "",
        "node_modules/a/marker": "",
        "node_modules/a/node_modules/limit": "",
        "node_modules/a/node_modules/b/file": "",
      });

      const from = path.join(root, "node_modules/a/node_modules/b");

      const nearest = yield* findNearestFile(["marker"], { from });

      assert.deepStrictEqual(nearest, Option.none());
      const furthest = yield* findFurthestFile(["marker"], { from });

      assert.deepStrictEqual(furthest, Option.none());
      const boundary = yield* findNearestFile(["limit"], { from });

      assert.deepStrictEqual(
        boundary,
        Option.some(path.join(root, "node_modules/a/node_modules/limit"))
      );

      const outside = yield* findNearestFile(["outside"], {
        from: path.join(root, "node_modules/a"),
      });

      assert.deepStrictEqual(outside, Option.none());
    })
  );
});

const statError = (tag: PlatformError.SystemErrorTag) =>
  PlatformError.systemError({ _tag: tag, module: "FileSystem", method: "stat" });

const statRoot = (file: string) =>
  file === "/marker"
    ? Effect.succeed({
        type: "File" as const,
        mtime: Option.none(),
        atime: Option.none(),
        birthtime: Option.none(),
        dev: 0n,
        ino: Option.none(),
        mode: 0,
        nlink: Option.none(),
        uid: Option.none(),
        gid: Option.none(),
        rdev: Option.none(),
        size: ByteSize.bytes(0),
        blksize: Option.none(),
        blocks: Option.none(),
      })
    : Effect.fail(statError("NotFound"));

it.layer(Layer.merge(FileSystem.layerNoop({ stat: statRoot }), Path.layer))(
  "filesystem root",
  (suite) => {
    suite.effect("considers files in the filesystem root", () =>
      Effect.gen(function* () {
        const found = yield* findNearestFile(["marker"], { from: "/nested" });

        assert.deepStrictEqual(found, Option.some("/marker"));
      })
    );

    suite.effect("reports the default start when no package file exists", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(readPackage());

        assert.propertyVal(error, "_tag", "FileNotFound");
        assert.propertyVal(error, "from", ".");
      })
    );
  }
);

const denied = statError("PermissionDenied");

it.layer(Layer.merge(FileSystem.layerNoop({ stat: () => Effect.fail(denied) }), Path.layer))(
  "permissions",
  (suite) => {
    suite.effect("catching FileNotFound leaves a package permission error intact", () =>
      Effect.gen(function* () {
        const failure = yield* readPackage({ from: "/secret" }).pipe(
          Effect.asSome,
          Effect.catchTag("FileNotFound", () => Effect.succeedNone),
          Effect.flip
        );

        assert.deepStrictEqual(failure, denied);
      })
    );

    suite.effect("reports denied permissions as a PlatformError", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(findNearestFile(["marker"], { from: "/secret" }));

        assert.propertyVal(error, "_tag", "PlatformError");
        assert.deepStrictEqual(error, denied);
      })
    );
  }
);
