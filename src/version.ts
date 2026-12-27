import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SemVer from "effect/SemVer";

import { applyDataLast } from "./_data-last";
import type { DataLastArguments } from "./_data-last";
import type { BumpedVersion } from "./_types";
import { InvalidVersion } from "./errors";
import { Version } from "./package-json";
import type { PackageJson } from "./package-json";

const releases = {
  Major: "major",
  Minor: "minor",
  Patch: "patch",
  PreMajor: "premajor",
  PreMinor: "preminor",
  PrePatch: "prepatch",
  PreRelease: "prerelease",
} as const;

/** The npm release operation to apply. */
export type VersionRelease = keyof typeof releases;

/** A release operation with an optional prerelease identifier. */
export type VersionBump =
  | VersionRelease
  | { readonly release: VersionRelease; readonly identifier?: string };

type ReleaseOf<Release extends VersionBump> = Release extends {
  readonly release: infer Kind extends VersionRelease;
}
  ? Kind
  : Extract<Release, VersionRelease>;

type BumpResult<Value extends PackageJson, Release extends VersionBump> = Result.Result<
  Omit<Value, "version"> & {
    readonly version: BumpedVersion<Value["version"], ReleaseOf<Release>>;
  },
  InvalidVersion
>;

const isRelease = Schema.is(Schema.Literals(Record.keys(releases)));

const advance = (
  parsed: SemVer.SemVer,
  release: VersionRelease,
  identifier: string | undefined
) => {
  const bumped = SemVer.bump(parsed, releases[release]);

  if (!release.startsWith("Pre") || identifier === undefined || identifier === "") {
    return bumped;
  }

  const prefix = identifier.split(".");
  const matches = prefix.every((part, index) => String(bumped.prerelease[index]) === part);

  return matches && Number.isFinite(Number(bumped.prerelease[prefix.length]))
    ? bumped
    : SemVer.withPrerelease(bumped, [...prefix, 0]);
};

const bump = (
  value: PackageJson,
  options: VersionBump
): Result.Result<PackageJson & { readonly version: Version }, InvalidVersion> =>
  Result.gen(function* () {
    if (value.version === undefined) {
      return yield* Result.fail(InvalidVersion.make({ reason: 'The package has no "version".' }));
    }

    const { release, identifier } = isRelease(options)
      ? { release: options, identifier: undefined }
      : options;

    const parsed = yield* SemVer.parse(value.version).pipe(
      Result.mapError(({ message }) => InvalidVersion.make({ reason: message }))
    );

    const version = yield* Result.try({
      try: () => SemVer.format(advance(parsed, release, identifier)),
      catch: (error) => InvalidVersion.make({ reason: String(error) }),
    });

    if (!Schema.is(Version)(version)) {
      return yield* Result.fail(
        InvalidVersion.make({ reason: `Invalid bumped version "${version}".` })
      );
    }

    return { ...value, version };
  });

/**
 * Returns the package with its next npm-style version. Build metadata is dropped.
 *
 * @group package.json
 */
export function bumpVersion<const Release extends VersionBump>(
  release: Release
): <const Value extends PackageJson>(value: Value) => BumpResult<Value, Release>;
export function bumpVersion<const Value extends PackageJson, const Release extends VersionBump>(
  value: Value,
  release: Release
): BumpResult<Value, Release>;
export function bumpVersion(
  ...args: DataLastArguments<PackageJson, [release: VersionBump]>
):
  | Result.Result<PackageJson, InvalidVersion>
  | ((value: PackageJson) => Result.Result<PackageJson, InvalidVersion>) {
  return applyDataLast(args, 1, bump);
}
