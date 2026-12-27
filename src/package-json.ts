import * as Schema from "effect/Schema";

/** As on semver.org. Digits only before the first letter, so that there is one way to match. */
const semver =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*)?(?:\+[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*)?$/u;

const Strings = Schema.Array(Schema.String);
const StringMap = Schema.Record(Schema.String, Schema.String);
const JsonMap = Schema.Record(Schema.String, Schema.Json);

const VersionText = Schema.TemplateLiteral([
  Schema.Finite,
  ".",
  Schema.Finite,
  ".",
  Schema.Finite,
  Schema.String,
]);

/**
 * A semantic version, such as `1.2.3-beta.1`. The inferred template type approximates
 * SemVer. The schema checks its grammar when reading or writing.
 *
 * @group package.json
 */
export const Version = VersionText.check(Schema.isPattern(semver));

export type Version = typeof Version.Type;

/** A package manager with its exact version. The template approximates the grammar the schema checks. */
const PackageManager = Schema.TemplateLiteral([
  Schema.Literals(["bun", "npm", "pnpm", "yarn"]),
  "@",
  VersionText,
]).check(Schema.makeFilter((value) => semver.test(value.slice(value.indexOf("@") + 1))));

/** A file in the package. Node.js refuses a target without `./`. */
const RelativePath = Schema.TemplateLiteral(["./", Schema.String]);

/** A person as an object, or as `Name <email> (url)`. */
const Person = Schema.Union([
  Schema.String,
  Schema.Struct({
    email: Schema.optionalKey(Schema.String),
    name: Schema.String,
    url: Schema.optionalKey(Schema.String),
  }),
]);

const People = Schema.Array(Person);

const Funding = Schema.Union([
  Schema.String,
  Schema.Struct({ type: Schema.optionalKey(Schema.String), url: Schema.String }),
]);

/** What a condition points to. `null` blocks a path, and a list is tried in order. */
export type Target<Path extends string> =
  | Path
  | null
  | readonly Target<Path>[]
  | { readonly [condition: string]: Target<Path> };

const targetOf = <Path extends string>(path: Schema.Codec<Path>): Schema.Codec<Target<Path>> => {
  const self: Schema.Codec<Target<Path>> = Schema.Union([
    path,
    Schema.Null,
    Schema.Array(Schema.suspend(() => self)),
    Schema.Record(
      Schema.String,
      Schema.suspend(() => self)
    ),
  ]);

  return self;
};

/**
 * What an entry of `exports` points to: a file in the package.
 *
 * @group package.json
 */
export const ExportTarget = targetOf(RelativePath);

export type ExportTarget = typeof ExportTarget.Type;

/**
 * What an entry of `imports` points to: a file in the package, or another package.
 *
 * @group package.json
 */
export const ImportTarget = targetOf(Schema.String);

export type ImportTarget = typeof ImportTarget.Type;

/** The fields that `publishConfig` can replace. */
const entryFields = {
  bin: Schema.optionalKey(Schema.Union([Schema.String, StringMap])),
  browser: Schema.optionalKey(
    Schema.Union([
      Schema.String,
      Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Literal(false)])),
    ])
  ),
  cpu: Schema.optionalKey(Strings),
  exports: Schema.optionalKey(ExportTarget),
  main: Schema.optionalKey(Schema.String),
  module: Schema.optionalKey(Schema.String),
  os: Schema.optionalKey(Strings),
  types: Schema.optionalKey(Schema.String),
  typesVersions: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Record(Schema.String, Strings))
  ),
  typings: Schema.optionalKey(Schema.String),
  jsdelivr: Schema.optionalKey(Schema.String),
  unpkg: Schema.optionalKey(Schema.String),
};

/**
 * The documented fields of a `package.json`. Pick from it to read only the fields you need.
 *
 * @group package.json
 */
export const PackageJsonFields = Schema.Struct({
  ...entryFields,
  $schema: Schema.optionalKey(Schema.String),
  config: Schema.optionalKey(JsonMap),
  directories: Schema.optionalKey(StringMap),
  gypfile: Schema.optionalKey(Schema.Boolean),
  author: Schema.optionalKey(Person),
  bugs: Schema.optionalKey(
    Schema.Union([
      Schema.String,
      Schema.Struct({
        email: Schema.optionalKey(Schema.String),
        url: Schema.optionalKey(Schema.String),
      }),
    ])
  ),
  bundleDependencies: Schema.optionalKey(Schema.Union([Strings, Schema.Boolean])),
  bundledDependencies: Schema.optionalKey(Schema.Union([Strings, Schema.Boolean])),
  contributors: Schema.optionalKey(People),
  dependencies: Schema.optionalKey(StringMap),
  dependenciesMeta: Schema.optionalKey(Schema.Record(Schema.String, JsonMap)),
  description: Schema.optionalKey(Schema.String),
  devDependencies: Schema.optionalKey(StringMap),
  devEngines: Schema.optionalKey(JsonMap),
  engines: Schema.optionalKey(StringMap),
  files: Schema.optionalKey(Strings),
  funding: Schema.optionalKey(Schema.Union([Funding, Schema.Array(Funding)])),
  homepage: Schema.optionalKey(Schema.String),
  imports: Schema.optionalKey(
    Schema.Record(Schema.TemplateLiteral(["#", Schema.String]), ImportTarget)
  ),
  keywords: Schema.optionalKey(Strings),
  libc: Schema.optionalKey(Strings),
  license: Schema.optionalKey(Schema.String),
  man: Schema.optionalKey(Schema.Union([Schema.String, Strings])),
  name: Schema.optionalKey(Schema.String),
  optionalDependencies: Schema.optionalKey(StringMap),
  overrides: Schema.optionalKey(JsonMap),
  packageManager: Schema.optionalKey(PackageManager),
  peerDependencies: Schema.optionalKey(StringMap),
  peerDependenciesMeta: Schema.optionalKey(Schema.Record(Schema.String, JsonMap)),
  private: Schema.optionalKey(Schema.Boolean),
  publishConfig: Schema.optionalKey(
    Schema.StructWithRest(
      Schema.Struct({
        ...entryFields,
        access: Schema.optionalKey(Schema.Literals(["public", "restricted"])),
        directory: Schema.optionalKey(Schema.String),
        executableFiles: Schema.optionalKey(Strings),
        linkDirectory: Schema.optionalKey(Schema.Boolean),
        provenance: Schema.optionalKey(Schema.Boolean),
        registry: Schema.optionalKey(Schema.String),
        tag: Schema.optionalKey(Schema.String),
      }),
      [JsonMap]
    )
  ),
  repository: Schema.optionalKey(
    Schema.Union([
      Schema.String,
      Schema.Struct({
        directory: Schema.optionalKey(Schema.String),
        type: Schema.optionalKey(Schema.String),
        url: Schema.String,
      }),
    ])
  ),
  resolutions: Schema.optionalKey(StringMap),
  scripts: Schema.optionalKey(StringMap),
  sideEffects: Schema.optionalKey(Schema.Union([Schema.Boolean, Strings])),
  type: Schema.optionalKey(Schema.Literals(["module", "commonjs"])),
  version: Schema.optionalKey(Version),
  workspaces: Schema.optionalKey(
    Schema.Union([
      Strings,
      Schema.Struct({
        nohoist: Schema.optionalKey(Strings),
        packages: Schema.optionalKey(Strings),
      }),
    ])
  ),
});

/**
 * A `package.json`: the documented fields, and any other field as JSON.
 *
 * @group package.json
 */
export const PackageJson = Schema.StructWithRest(PackageJsonFields, [JsonMap]);

export type PackageJson = typeof PackageJson.Type;
