import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as PlatformError from "effect/PlatformError";
import type * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expectTypeOf, it } from "vite-plus/test";

import {
  findNearestFile,
  getGitConfigValue,
  getGitConfigValues,
  readPackage,
  readPackageAs,
  setGitConfigValues,
  sortPackage,
} from "../src/index";
import * as Pkg from "../src/index";
import type {
  DocumentFormat,
  ExportTarget,
  FileNotFound,
  GitConfig,
  InvalidContent,
  InvalidGitKey,
  InvalidSyntax,
  PackageJson,
  UnsafeWrite,
  Version,
  updatePackage,
} from "../src/index";

const chooseField = (name: string): "name" | "version" => (name === "name" ? "name" : "version");

const choosePath = (path: string): string => path;

const chooseKey = (key: string): "core.name" | "core" => (key === "core" ? "core" : "core.name");

const getCustom = (value: PackageJson) => value["custom"];

describe("public types", () => {
  it("infers the package and schema types", () => {
    expectTypeOf<PackageJson["name"]>().toEqualTypeOf<string | undefined>();

    expectTypeOf(getCustom).returns.toEqualTypeOf<Schema.Json | undefined>();

    expectTypeOf<null>().toExtend<PackageJson["exports"]>();

    type ReadError =
      | FileNotFound
      | InvalidContent
      | InvalidSyntax
      | PlatformError.PlatformError
      | PlatformError.BadArgument;

    expectTypeOf<Effect.Error<ReturnType<typeof readPackage>>>().toEqualTypeOf<ReadError>();

    expectTypeOf<Effect.Error<ReturnType<typeof updatePackage>>>().toEqualTypeOf<
      ReadError | Pkg.FileChanged | UnsafeWrite
    >();

    const Name = Schema.Struct({ name: Schema.String });
    const readName = readPackageAs(Name);

    expectTypeOf<Effect.Success<typeof readName>>().toEqualTypeOf<{ readonly name: string }>();
  });

  it("connects required fields and file names to the result", () => {
    const read = readPackage({ require: ["name"] });

    type Value = Effect.Success<typeof read>["value"];

    expectTypeOf<Value["name"]>().toEqualTypeOf<string>();
    expectTypeOf<Value["version"]>().toEqualTypeOf<Version | undefined>();

    expectTypeOf<"unknownField">().not.toExtend<
      NonNullable<Pkg.ReadPackageOptions["require"]>[number]
    >();

    const fields = ["name", "version"] as const;
    const fixed = readPackage({ require: fields });

    expectTypeOf<Effect.Success<typeof fixed>["value"]["version"]>().toEqualTypeOf<Version>();

    const dynamic: ("name" | "version")[] = [];
    const wide = readPackage({ require: dynamic });

    expectTypeOf<Effect.Success<typeof wide>["value"]["name"]>().toEqualTypeOf<
      string | undefined
    >();

    const mixed = readPackage({ require: [chooseField("name"), "private"] });

    expectTypeOf<Effect.Success<typeof mixed>["value"]["name"]>().toEqualTypeOf<
      string | undefined
    >();
    expectTypeOf<Effect.Success<typeof mixed>["value"]["private"]>().toEqualTypeOf<boolean>();

    const empty = readPackage({ require: [] });

    expectTypeOf<Effect.Success<typeof empty>["value"]["name"]>().toEqualTypeOf<
      string | undefined
    >();

    const single = findNearestFile(["package.json"]);
    const nested = findNearestFile([".git/config"]);
    const union = findNearestFile(["package.json", "tsconfig.json"]);

    expectTypeOf<Effect.Success<typeof single>>().toEqualTypeOf<
      Option.Option<`${string}package.json`>
    >();
    expectTypeOf<Effect.Success<typeof nested>>().toEqualTypeOf<Option.Option<string>>();
    expectTypeOf<Effect.Success<typeof union>>().toEqualTypeOf<
      Option.Option<`${string}package.json` | `${string}tsconfig.json`>
    >();
  });

  it("infers new document formats and preserves the type of a sorted package", () => {
    const wide = choosePath("file");
    const value = { name: "demo", custom: 1 } as const;

    expectTypeOf(Pkg.makePackage("package.json", value).format).toEqualTypeOf<"Json">();
    expectTypeOf(Pkg.makePackage("package.json5", value).format).toEqualTypeOf<"Json5">();
    expectTypeOf(Pkg.makePackage("package.yaml", value).format).toEqualTypeOf<"Yaml">();
    expectTypeOf(Pkg.makePackage("package.yml", value).format).toEqualTypeOf<"Yaml">();
    expectTypeOf(Pkg.makePackage(wide, value).format).toEqualTypeOf<DocumentFormat>();
    expectTypeOf(Pkg.makeTsconfig("tsconfig.json", {}).format).toEqualTypeOf<"Json">();
    expectTypeOf(sortPackage(value)).toEqualTypeOf<typeof value>();
  });

  it("rejects malformed versions, export targets and import keys", () => {
    expectTypeOf<"1.2">().not.toExtend<Version>();
    expectTypeOf<"index.js">().not.toExtend<ExportTarget>();
    expectTypeOf<"alias">().not.toExtend<keyof NonNullable<PackageJson["imports"]>>();
  });

  it("tracks errors for literal, union, template and wide Git keys", () => {
    const config: GitConfig = { path: "config", source: "", text: "", entries: [] };
    const wide = choosePath("core.name");
    const template: `remote.${string}.url` = `remote.${wide}.url`;
    const union = chooseKey(wide);
    const read = getGitConfigValues("core.name")(config);
    const invalid = getGitConfigValue(config, "core");
    const dynamic = getGitConfigValues(config, wide);
    const withHole = getGitConfigValues(config, template);
    const either = getGitConfigValue(union)(config);
    const set = setGitConfigValues("core.name", [])(config);
    const badSet = setGitConfigValues(config, "core", []);
    const wideSet = setGitConfigValues(config, wide, []);

    expectTypeOf(read).toEqualTypeOf<Result.Result<readonly (string | true)[]>>();
    expectTypeOf(invalid).toEqualTypeOf<Result.Result<never, InvalidGitKey>>();
    expectTypeOf(dynamic).toEqualTypeOf<Result.Result<readonly (string | true)[], InvalidGitKey>>();
    expectTypeOf(withHole).toEqualTypeOf<typeof dynamic>();
    expectTypeOf(either).toEqualTypeOf<
      Result.Result<Option.Option<string | true>> | Result.Result<never, InvalidGitKey>
    >();
    expectTypeOf(set).toEqualTypeOf<Result.Result<GitConfig, InvalidSyntax | UnsafeWrite>>();
    expectTypeOf(badSet).toEqualTypeOf<Result.Result<never, InvalidGitKey>>();
    expectTypeOf(wideSet).toEqualTypeOf<
      Result.Result<GitConfig, InvalidGitKey | InvalidSyntax | UnsafeWrite>
    >();
  });
});
