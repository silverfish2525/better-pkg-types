import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Result from "effect/Result";

import * as Pkg from "../src/index";
import { writeFixture } from "./fixtures";

it.layer(NodeServices.layer)("literal types agree with runtime values", (suite) => {
  suite.effect("preserves the Prod range in both forms", () =>
    Effect.sync(() => {
      const direct = Pkg.addDependency({}, { name: "x", range: "^1", type: "Prod" });
      const piped = Pkg.addDependency({ name: "x", range: "^1", type: "Prod" })({});
      const directRange: "^1" = direct.dependencies.x;
      const pipedRange: "^1" = piped.dependencies.x;

      assert.deepStrictEqual([directRange, pipedRange], ["^1", "^1"]);
    })
  );

  suite.effect("preserves the Dev range in both forms", () =>
    Effect.sync(() => {
      const direct = Pkg.addDependency({}, { name: "x", range: "^1", type: "Dev" });
      const piped = Pkg.addDependency({ name: "x", range: "^1", type: "Dev" })({});
      const directRange: "^1" = direct.devDependencies.x;
      const pipedRange: "^1" = piped.devDependencies.x;

      assert.deepStrictEqual([directRange, pipedRange], ["^1", "^1"]);
    })
  );

  suite.effect("preserves the Optional range in both forms", () =>
    Effect.sync(() => {
      const direct = Pkg.addDependency({}, { name: "x", range: "^1", type: "Optional" });
      const piped = Pkg.addDependency({ name: "x", range: "^1", type: "Optional" })({});
      const directRange: "^1" = direct.optionalDependencies.x;
      const pipedRange: "^1" = piped.optionalDependencies.x;

      assert.deepStrictEqual([directRange, pipedRange], ["^1", "^1"]);
    })
  );

  suite.effect("preserves the Peer range in both forms", () =>
    Effect.sync(() => {
      const direct = Pkg.addDependency({}, { name: "x", range: "^1", type: "Peer" });
      const piped = Pkg.addDependency({ name: "x", range: "^1", type: "Peer" })({});
      const directRange: "^1" = direct.peerDependencies.x;
      const pipedRange: "^1" = piped.peerDependencies.x;

      assert.deepStrictEqual([directRange, pipedRange], ["^1", "^1"]);
    })
  );

  suite.effect("preserves the OptionalPeer range in both forms", () =>
    Effect.sync(() => {
      const direct = Pkg.addDependency({}, { name: "x", range: "^1", type: "OptionalPeer" });
      const piped = Pkg.addDependency({ name: "x", range: "^1", type: "OptionalPeer" })({});
      const directRange: "^1" = direct.peerDependencies.x;
      const pipedRange: "^1" = piped.peerDependencies.x;

      assert.deepStrictEqual([directRange, pipedRange], ["^1", "^1"]);
      assert.deepStrictEqual(direct.peerDependenciesMeta.x, { optional: true });
      assert.deepStrictEqual(piped.peerDependenciesMeta, direct.peerDependenciesMeta);
    })
  );

  suite.effect("checks Git keys in both forms", () =>
    Effect.gen(function* () {
      const config = yield* Effect.fromResult(Pkg.parseGitConfig("[core]\nname = old\n"));

      const direct: Result.Result<Option.Option<string | true>> = Pkg.getGitConfigValue(
        config,
        "core.name"
      );

      const piped: typeof direct = Pkg.getGitConfigValue("core.name")(config);

      const invalidDirect: Result.Result<never, Pkg.InvalidGitKey> = Pkg.getGitConfigValue(
        config,
        "core"
      );

      const invalidPiped: typeof invalidDirect = Pkg.getGitConfigValue("core")(config);

      const edited: Result.Result<Pkg.GitConfig, Pkg.InvalidSyntax | Pkg.UnsafeWrite> =
        Pkg.setGitConfigValues(config, "core.name", ["new"]);

      const editedPiped: typeof edited = Pkg.setGitConfigValues("core.name", ["new"])(config);
      const invalidEdit: typeof invalidDirect = Pkg.setGitConfigValues(config, "core", []);
      const invalidEditPiped: typeof invalidDirect = Pkg.setGitConfigValues("core", [])(config);

      assert.deepStrictEqual(direct, Result.succeed(Option.some("old")));
      assert.deepStrictEqual(piped, direct);
      assert.deepStrictEqual(editedPiped, edited);

      const changed = yield* Effect.fromResult(edited);

      assert.deepStrictEqual(
        Pkg.getGitConfigValue(changed, "core.name"),
        Result.succeed(Option.some("new"))
      );
      const bad = Result.fail(Pkg.InvalidGitKey.make({ key: "core" }));

      assert.deepStrictEqual(
        [invalidDirect, invalidPiped, invalidEdit, invalidEditPiped],
        [bad, bad, bad, bad]
      );
    })
  );

  suite.effect("checks repeated Git values in both forms", () =>
    Effect.gen(function* () {
      const config = yield* Effect.fromResult(
        Pkg.parseGitConfig('[remote "origin"]\nfetch = a\nfetch = b\n')
      );

      const direct: Result.Result<readonly (string | true)[]> = Pkg.getGitConfigValues(
        config,
        "remote.origin.fetch"
      );

      const piped: typeof direct = Pkg.getGitConfigValues("remote.origin.fetch")(config);

      const invalid: Result.Result<never, Pkg.InvalidGitKey> = Pkg.getGitConfigValues(
        config,
        "remote"
      );

      const invalidPiped: typeof invalid = Pkg.getGitConfigValues("remote")(config);

      assert.deepStrictEqual(direct, Result.succeed(["a", "b"]));
      assert.deepStrictEqual(piped, direct);
      assert.deepStrictEqual(invalid, Result.fail(Pkg.InvalidGitKey.make({ key: "remote" })));
      assert.deepStrictEqual(invalidPiped, invalid);
    })
  );

  suite.effect("preserves sorted values and document formats", () =>
    Effect.sync(() => {
      const sorted = Pkg.sortPackage({ scripts: { z: "last", a: "first" }, name: "project" });

      const name: "project" = sorted.name;
      const command: "first" = sorted.scripts.a;
      const pkg = Pkg.makePackage("package.yaml", sorted);
      const config = Pkg.makeTsconfig("tsconfig.json5", { compilerOptions: { target: "ESNext" } });

      const yaml: "Yaml" = pkg.format;
      const json5: "Json5" = config.format;
      const target: "ESNext" = config.value.compilerOptions.target;

      assert.deepStrictEqual(
        [name, command, yaml, json5, target],
        ["project", "first", "Yaml", "Json5", "ESNext"]
      );
      assert.deepStrictEqual(pkg.value, sorted);
      assert.deepStrictEqual(Record.keys(sorted.scripts), ["a", "z"]);
    })
  );

  suite.effect("keeps literal construction and write metadata", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({ "tsconfig.json": "// config\n{}" });

      const seed = Pkg.makePackage("package.json", { name: "before" });

      const filename: "package.json" = seed.path;
      const text: "" = seed.text;
      const format: "Json" = seed.format;
      const created = yield* Pkg.writePackage({ ...seed, path: path.join(root, filename) });
      const changed = yield* Pkg.updatePackage(() => ({ name: "after" }), { from: root });
      const cfg = yield* Pkg.readTsconfig({ from: root });
      const before: "before" = created.value.name;
      const after: "after" = changed.value.name;
      const cfgFormat: "Json" | "Jsonc" = cfg.format;

      assert.deepStrictEqual(
        [text, format, before, after, cfgFormat],
        ["", "Json", "before", "after", "Jsonc"]
      );
    })
  );

  suite.effect("retains literal catalog ranges that pass through", () =>
    Effect.gen(function* () {
      const catalogs = { default: {}, named: {} };

      const unchanged: Result.Result<"workspace:^"> = Pkg.resolveCatalogRange({
        name: "pkg",
        range: "workspace:^",
      })(catalogs);

      const range = yield* Effect.fromResult(unchanged);

      assert.strictEqual(range, "workspace:^");
    })
  );

  suite.effect("increments exact versions and retains other package fields", () =>
    Effect.gen(function* () {
      const minor = yield* Effect.fromResult(
        Pkg.bumpVersion({ name: "pkg", version: "1.9.9" }, "Minor")
      );

      const major = yield* Effect.fromResult(Pkg.bumpVersion("Major")({ version: "99.2.3" }));

      const patch = yield* Effect.fromResult(
        Pkg.bumpVersion({ release: "Patch" })({ version: "1.2.1099" })
      );

      const minorVersion: "1.10.0" = minor.version;
      const majorVersion: "100.0.0" = major.version;
      const patchVersion: "1.2.1100" = patch.version;
      const name: "pkg" = minor.name;

      assert.deepStrictEqual(
        [minorVersion, majorVersion, patchVersion, name],
        ["1.10.0", "100.0.0", "1.2.1100", "pkg"]
      );
    })
  );

  suite.effect("returns paths with the promised suffix and required fields", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "package.json": '{"name":"project"}',
        "yarn.lock": "",
        "tsconfig.json": '{"files":["src.ts"]}',
      });

      const found: Option.Option<`${string}package.json`> = yield* Pkg.findNearestFile(
        ["package.json"],
        { from: root }
      );

      const normalized: Option.Option<string> = yield* Pkg.findNearestFile(
        [".", "..", "sub/../package.json"],
        { from: root }
      );

      const furthest: Option.Option<`${string}tsconfig.json`> = yield* Pkg.findFurthestFile(
        ["tsconfig.json"],
        { from: root }
      );

      const lockfile: Option.Option<string> = yield* Pkg.findLockfile({ from: root });

      const pkg = yield* Pkg.readPackage({ from: root, require: ["name"] });
      const config = yield* Pkg.readTsconfig({ from: root, require: ["files"] });
      const name: string = pkg.value.name;
      const files: readonly string[] = config.value.files;

      assert.deepStrictEqual(lockfile, Option.some(path.join(root, "yarn.lock")));
      assert.deepStrictEqual(found, Option.some(path.join(root, "package.json")));
      assert.deepStrictEqual(normalized, found);
      assert.deepStrictEqual(furthest, Option.some(path.join(root, "tsconfig.json")));
      assert.strictEqual(name, "project");
      assert.deepStrictEqual(files, ["src.ts"]);
    })
  );
});
