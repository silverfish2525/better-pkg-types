import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { resolveTsconfig } from "../src/index";
import { writeFixture } from "./fixtures";

const fixture = {
  "app/src/i.ts": "export {}\n",
  "app/tsconfig.json": `{ "extends": ["../base/sub/a", "@x/cfg", "exp/strict"], "compilerOptions": { "rootDir": "." , "declarationDir":"\${configDir}/d","declaration":true}, "files": ["src/i.ts"], "watchOptions": {"watchDirectory":"useFsEvents"} }\n`,
  "base/sub/a.json": `{ "compilerOptions": { "strict": true, "outDir": "../out", "generateCpuProfile": "profiles/cpu", "generateTrace": "trace", "pprofDir": "pprof", "paths": {"~/*": ["./lib/*"]}, "typeRoots": ["./types"] }, "include": ["src/**/*", "\${configDir}/gen"], "references": [{"path":"../x"}], "typeAcquisition": {"enable": true}, "compileOnSave": true, "watchOptions": {"watchFile":"useFsEvents","excludeFiles":["q"]} }\n`,
  "base/x/tsconfig.json": '{"compilerOptions":{"composite":true}}\n',
  "node_modules/@x/cfg/my.json": '{"compilerOptions":{"strict":false,"target":"es2022"}}\n',
  "node_modules/@x/cfg/package.json": '{"name":"@x/cfg","tsconfig":"./my.json"}\n',
  "node_modules/exp/cfgs/strict.json": '{"compilerOptions":{"noImplicitAny":true}}\n',
  "node_modules/exp/package.json":
    '{"name":"exp","exports":{"./*":{"import":"./no/*.json","require":"./cfgs/*.json"}}}\n',
};

it.layer(NodeServices.layer)("resolveTsconfig", (suite) => {
  suite.effect("merges an extends array and resolves paths from their source files", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture(fixture);
      const at = (file: string) => path.join(root, file);
      const resolved = yield* resolveTsconfig({ from: at("app") });

      assert.deepStrictEqual(resolved, {
        files: [
          "base/sub/a.json",
          "node_modules/@x/cfg/my.json",
          "node_modules/exp/cfgs/strict.json",
          "app/tsconfig.json",
        ].map(at),
        path: at("app/tsconfig.json"),
        value: {
          compilerOptions: {
            strict: false,
            target: "es2022",
            noImplicitAny: true,
            outDir: at("base/out"),
            generateCpuProfile: at("base/sub/profiles/cpu"),
            generateTrace: at("base/sub/trace"),
            pprofDir: "pprof",
            paths: { "~/*": [at("base/sub/lib/*")] },
            typeRoots: [at("base/sub/types")],
            rootDir: at("app"),
            declarationDir: at("app/d"),
            declaration: true,
          },
          include: [at("base/sub/src/**/*"), at("app/gen")],
          compileOnSave: true,
          watchOptions: {
            watchFile: "useFsEvents",
            excludeFiles: ["q"],
            watchDirectory: "useFsEvents",
          },
          files: [at("app/src/i.ts")],
        },
      });
    })
  );

  suite.effect("resolves a diamond, an unexported subpath, and paths with a baseUrl", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "tsconfig.json": '{"extends":["./left","./right","lib/base"],"files":["src.ts"]}',
        "left.json": '{"extends":"./shared","compilerOptions":{"strict":true}}',
        "right.json": '{"extends":"./shared","compilerOptions":{"noImplicitAny":true}}',
        "shared.json": '{"compilerOptions":{"target":"es2022"}}',
        "node_modules/lib/package.json": "{}",
        "node_modules/lib/base.json":
          '{"compilerOptions":{"baseUrl":"./src","paths":{"a":["a.ts"]}}}',
        "src.ts": "export {}",
      });

      const at = (file: string) => path.join(root, file);
      const resolved = yield* resolveTsconfig({ from: root });

      assert.deepStrictEqual(resolved, {
        files: [
          "shared.json",
          "left.json",
          "right.json",
          "node_modules/lib/base.json",
          "tsconfig.json",
        ].map(at),
        path: at("tsconfig.json"),
        value: {
          compilerOptions: {
            target: "es2022",
            strict: true,
            noImplicitAny: true,
            baseUrl: at("node_modules/lib/src"),
            paths: { a: [at("node_modules/lib/src/a.ts")] },
          },
          files: [at("src.ts")],
        },
      });
    })
  );

  suite.effect("reports a cycle, a missing base, and an export blocked by null", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "cycle/tsconfig.json": '{"extends":"./base"}',
        "cycle/base.json": '{"extends":"./tsconfig"}',
        "missing/tsconfig.json": '{"extends":"./missing"}',
        "blocked/tsconfig.json": '{"extends":"lib/base"}',
        "node_modules/lib/package.json": '{"exports":{"./base":null}}',
        "node_modules/lib/base.json": "{}",
      });

      const cycle = yield* Effect.flip(resolveTsconfig({ from: path.join(root, "cycle") }));
      const missing = yield* Effect.flip(resolveTsconfig({ from: path.join(root, "missing") }));
      const blocked = yield* Effect.flip(resolveTsconfig({ from: path.join(root, "blocked") }));

      assert.propertyVal(cycle, "_tag", "CircularExtends");
      assert.propertyVal(missing, "_tag", "FileNotFound");
      assert.propertyVal(blocked, "_tag", "FileNotFound");
    })
  );
});

it.layer(NodeServices.layer)("package exports in extends", (suite) => {
  suite.effect("chooses package entry points and ignores unrelated patterns", () =>
    Effect.gen(function* () {
      const { root, path } = yield* writeFixture({
        "tsconfig.json": '{"extends":["root-export","direct","fallback","patterns/base"]}',
        "node_modules/root-export/package.json": '{"exports":{"node":["./root.json"]}}',
        "node_modules/root-export/root.json": '{"compilerOptions":{"strict":true}}',
        "node_modules/direct/package.json": '{"exports":"./config.json"}',
        "node_modules/direct/config.json": '{"compilerOptions":{"noImplicitAny":true}}',
        "node_modules/fallback/package.json": "{}",
        "node_modules/fallback/tsconfig.json": '{"compilerOptions":{"declaration":true}}',
        "node_modules/patterns/package.json":
          '{"exports":{"./no":"./unused.json","./*/nested":"./unused.json","./other/*":"./unused.json","./base":"./base.json"}}',
        "node_modules/patterns/base.json": '{"compilerOptions":{"noEmit":true}}',
        "blocked/tsconfig.json": '{"extends":"root-export/sub"}',
        "absent/tsconfig.json": '{"extends":"absent-package"}',
      });

      const value = yield* resolveTsconfig({ from: root });
      const blocked = yield* Effect.flip(resolveTsconfig({ from: path.join(root, "blocked") }));
      const absent = yield* Effect.flip(resolveTsconfig({ from: path.join(root, "absent") }));

      assert.deepStrictEqual(value.value, {
        compilerOptions: { strict: true, noImplicitAny: true, declaration: true, noEmit: true },
      });
      assert.propertyVal(blocked, "_tag", "FileNotFound");
      assert.propertyVal(absent, "_tag", "FileNotFound");
    })
  );
});
