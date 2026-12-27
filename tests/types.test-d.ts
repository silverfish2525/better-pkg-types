import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as PlatformError from "effect/PlatformError";
import type * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { describe, expectTypeOf, it } from "vite-plus/test";

import type { JsonObject } from "../src/_json";
import { isRecord } from "../src/_json";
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

interface OptionalLib {
  readonly lib?: readonly ["bogus"];
}

interface HiddenDependencyType {
  readonly name: "x";
  readonly range: "1";
}

type Repeat10<Text extends string> =
  `${Text}${Text}${Text}${Text}${Text}${Text}${Text}${Text}${Text}${Text}`;

type LongGitKey = `core.${Repeat10<Repeat10<Repeat10<"x">>>}`;

const mixedGitKey = (key: string): "bad" | `x.${string}` =>
  key.startsWith("x.") ? `x.${key.slice(2)}` : "bad";

const chooseField = (name: string): "name" | "version" => (name === "name" ? "name" : "version");

const choosePath = (path: string): string => path;

const chooseKey = (key: string): "core.name" | "core" => (key === "core" ? "core" : "core.name");

const getCustom = (value: PackageJson) => value["custom"];

const chooseKnownTarget = (input: string): "ESNext" | "es2022" =>
  input === "next" ? "ESNext" : "es2022";

const chooseUnknownTarget = (input: string): "ESNext" | "es2099" =>
  input === "next" ? "ESNext" : "es2099";

const chooseVersion = (name: string): "1.9.9" | "2.99.0" => (name === "first" ? "1.9.9" : "2.99.0");

const chooseRelease = (name: string): "Major" | "Minor" => (name === "major" ? "Major" : "Minor");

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
    expectTypeOf<Effect.Success<typeof union>>().toEqualTypeOf<Option.Option<string>>();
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

  it("checks authored compiler options and preserves accepted literals", () => {
    const doc = Pkg.makeTsconfig("tsconfig.json", {
      compilerOptions: {
        target: "ESNext",
        module: "NodeNext",
        moduleResolution: "nodenext",
        moduleDetection: "Force",
        jsx: "react-jsx",
        newLine: "LF",
        ignoreDeprecations: "6.0",
        lib: ["es2022", "DOM"],
      },
    });

    const saved = Pkg.writeTsconfig(doc);

    const updated = Pkg.updateTsconfig((value) => ({
      ...value,
      compilerOptions: { ...value.compilerOptions, target: "es2022" },
    }));

    expectTypeOf(doc.value.compilerOptions.target).toEqualTypeOf<"ESNext">();
    expectTypeOf(doc.value.compilerOptions.module).toEqualTypeOf<"NodeNext">();
    expectTypeOf(doc.value.compilerOptions.lib).toEqualTypeOf<readonly ["es2022", "DOM"]>();
    expectTypeOf<Effect.Success<typeof saved>["value"]>().toEqualTypeOf<typeof doc.value>();
    expectTypeOf<
      Effect.Success<typeof updated>["value"]["compilerOptions"]["target"]
    >().toEqualTypeOf<"es2022">();

    const wide = choosePath("future-target");
    const fromReader = Pkg.readTsconfig();

    expectTypeOf<
      NonNullable<Effect.Success<typeof fromReader>["value"]["compilerOptions"]>["target"]
    >().toEqualTypeOf<string | undefined>();
    expectTypeOf(
      Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { target: wide, lib: [wide] } }).value
        .compilerOptions.target
    ).toEqualTypeOf<string>();

    const union = Pkg.makeTsconfig("tsconfig.json", {
      compilerOptions: { target: chooseKnownTarget(wide) },
    });

    expectTypeOf(union.value.compilerOptions.target).toEqualTypeOf<"ESNext" | "es2022">();

    // @ts-expect-error A union must contain only accepted literals.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { target: chooseUnknownTarget(wide) } });
    // @ts-expect-error A target must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { target: "es2099" } });
    // @ts-expect-error A module must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { module: "unknown" } });
    // @ts-expect-error A module resolution mode must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { moduleResolution: "unknown" } });
    // @ts-expect-error A module detection mode must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { moduleDetection: "unknown" } });
    // @ts-expect-error A JSX mode must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { jsx: "unknown" } });
    // @ts-expect-error A newline style must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { newLine: "unknown" } });
    // @ts-expect-error The deprecation release must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { ignoreDeprecations: "unknown" } });
    // @ts-expect-error Each lib entry must be known.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: { lib: ["DOM", "unknown"] } });
    // @ts-expect-error Update callbacks check the authored compiler options too.
    const badUpdate = Pkg.updateTsconfig(() => ({ compilerOptions: { target: "es2099" } }));

    const badWrite = Pkg.writeTsconfig({
      ...doc,
      // @ts-expect-error Writing a document with an invalid literal target is rejected.
      value: { compilerOptions: { target: "es2099" } },
    });

    expectTypeOf(badUpdate).toExtend<Effect.Effect<unknown, unknown, unknown>>();
    expectTypeOf(badWrite).toExtend<Effect.Effect<unknown, unknown, unknown>>();
  });

  it("accepts compiler options from TypeScript 5 and 6", () => {
    const legacy = Pkg.makeTsconfig("tsconfig.json", {
      compilerOptions: {
        target: "ES3",
        module: "AMD",
        moduleResolution: "Classic",
        lib: ["es2022.sharedmemory"],
      },
    });

    const legacyNode = Pkg.makeTsconfig("tsconfig.json", {
      compilerOptions: { target: "es5", module: "System", moduleResolution: "Node10" },
    });

    expectTypeOf(legacy.value.compilerOptions.target).toEqualTypeOf<"ES3">();
    expectTypeOf(legacyNode.value.compilerOptions.moduleResolution).toEqualTypeOf<"Node10">();
  });

  it("keeps version and catalog results wide when the inputs can vary", () => {
    const versionUnion = Pkg.bumpVersion({ version: chooseVersion("first") }, "Minor");
    const releaseUnion = Pkg.bumpVersion({ version: "1.9.9" }, chooseRelease("major"));
    const prerelease = Pkg.bumpVersion({ version: "1.2.3-beta.1" }, "Patch");

    const range = Pkg.resolveCatalogRange(
      { default: {}, named: {} },
      { name: "pkg", range: choosePath("catalog:") }
    );

    expectTypeOf<
      Extract<typeof versionUnion, Result.Success<unknown, unknown>>["success"]["version"]
    >().toEqualTypeOf<Version>();
    expectTypeOf(releaseUnion).toEqualTypeOf<typeof versionUnion>();
    expectTypeOf(prerelease).toEqualTypeOf<typeof versionUnion>();
    expectTypeOf(range).toEqualTypeOf<Result.Result<string, Pkg.MissingCatalogEntry>>();
  });

  it("does not claim unknown object entries contain JSON", () => {
    expectTypeOf(isRecord).guards.not.toExtend<JsonObject>();
  });

  it("keeps structural reader options, search names and mixed Git keys wide", () => {
    const pkgOptions: Pkg.ReadPackageOptions = { from: "." };
    const cfgOptions: Pkg.ReadTsconfigOptions = { from: "." };
    const pkg = Pkg.readPackage(pkgOptions);
    const cfg = Pkg.readTsconfig(cfgOptions);

    expectTypeOf<Effect.Success<typeof pkg>["value"]["name"]>().toEqualTypeOf<string | undefined>();
    expectTypeOf<Effect.Success<typeof cfg>["value"]["files"]>().toEqualTypeOf<
      readonly string[] | undefined
    >();
    expectTypeOf<Effect.Success<typeof cfg>["format"]>().toEqualTypeOf<"Json" | "Jsonc">();

    // @ts-expect-error A required tuple type needs an actual options argument.
    const absent = Pkg.readPackage<{ readonly require: readonly ["name"] }>();

    // @ts-expect-error An explicit options type cannot supply the missing require property.
    const omitted = Pkg.readTsconfig<{ readonly require: readonly ["files"] }>({ from: "." });

    expectTypeOf(absent).toExtend<Effect.Effect<unknown, unknown, unknown>>();
    expectTypeOf(omitted).toExtend<Effect.Effect<unknown, unknown, unknown>>();

    const found = findNearestFile([
      `sub${choosePath("/../")}package.json` as const,
      "a\\b",
      ".",
      "..",
    ]);

    expectTypeOf<Effect.Success<typeof found>>().toEqualTypeOf<Option.Option<string>>();

    const lookup = getGitConfigValue(mixedGitKey("x.b"));

    expectTypeOf<Result.Result<Option.Option<string | true>, InvalidGitKey>>().toExtend<
      ReturnType<typeof lookup>
    >();
    expectTypeOf<ReturnType<typeof getGitConfigValue<LongGitKey>>>().toExtend<
      Result.Result<Option.Option<string | true>, InvalidGitKey>
    >();
  });

  it("checks optional lib tuples and keeps constructed document metadata", () => {
    const options: OptionalLib = { lib: ["bogus"] };

    // @ts-expect-error Optional lib tuples still reject invalid entries.
    Pkg.makeTsconfig("tsconfig.json", { compilerOptions: options });

    const pkg = Pkg.makePackage("demo.json", { name: "demo" });
    const cfg = Pkg.makeTsconfig("tsconfig.json", {});

    expectTypeOf(pkg.path).toEqualTypeOf<"demo.json">();
    expectTypeOf(pkg.text).toEqualTypeOf<"">();
    expectTypeOf(cfg.path).toEqualTypeOf<"tsconfig.json">();
    expectTypeOf(cfg.text).toEqualTypeOf<"">();
    expectTypeOf<
      Effect.Success<ReturnType<typeof Pkg.writePackage<typeof pkg.value, "Json">>>["value"]["name"]
    >().toEqualTypeOf<"demo">();

    const update = Pkg.updatePackage(() => ({ name: "updated" }));

    expectTypeOf<Effect.Success<typeof update>["value"]["name"]>().toEqualTypeOf<"updated">();
  });

  it("does not promise production dependencies for a structurally hidden type", () => {
    const dev = { name: "x", range: "1", type: "Dev" } as const;
    const hidden: HiddenDependencyType = dev;
    const edited = Pkg.addDependency({}, hidden);

    expectTypeOf(edited).toEqualTypeOf<PackageJson>();
  });

  it("only requires dependency keys that are single literals", () => {
    const prod = Pkg.addDependency({}, { name: "pkg", range: "^1", type: "Prod" });

    expectTypeOf(prod.dependencies.pkg).toEqualTypeOf<"^1">();

    const peer = Pkg.addDependency({ name: "@scope/pkg", range: "^2", type: "OptionalPeer" })({});

    expectTypeOf(peer.peerDependencies["@scope/pkg"]).toEqualTypeOf<"^2">();
    expectTypeOf(peer.peerDependenciesMeta["@scope/pkg"].optional).toEqualTypeOf<true>();

    const union = Pkg.addDependency({}, { name: chooseField("name"), range: "^1", type: "Dev" });

    expectTypeOf(union.devDependencies["name"]).toEqualTypeOf<string | undefined>();

    const wide = Pkg.addDependency({}, { name: choosePath("pkg"), range: "^1", type: "Prod" });

    expectTypeOf(wide.dependencies["pkg"]).toEqualTypeOf<string | undefined>();
  });
});
