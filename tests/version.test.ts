import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as Pkg from "../src/index";

it.effect.each([
  ["1.2.3-beta.1", "Patch", undefined, "1.2.3"],
  ["1.2.3-beta.1", "PreRelease", undefined, "1.2.3-beta.2"],
  ["1.2.3-beta.1", "PreRelease", "rc", "1.2.3-rc.0"],
  ["1.2.3-beta.1", "PreRelease", "beta", "1.2.3-beta.2"],
  ["1.2.3+build", "PreMajor", "rc", "2.0.0-rc.0"],
  ["1.2.3+build", "PreMinor", undefined, "1.3.0-0"],
  ["1.2.3+build", "PreMinor", "", "1.3.0-0"],
  ["1.2.3+build", "PrePatch", "rc.1", "1.2.4-rc.1.0"],
] as const)(
  "bumps %s with %s and prerelease %s to %s",
  ([version, release, identifier, expected]) =>
    Effect.gen(function* () {
      const options = identifier === undefined ? { release } : { release, identifier };
      const result = yield* Effect.fromResult(Pkg.bumpVersion({ version }, options));

      assert.strictEqual(result.version, expected);
    })
);

it.effect("rejects missing versions, out-of-range components and invalid identifiers", () =>
  Effect.gen(function* () {
    const missing = yield* Pkg.bumpVersion({}, "Patch").pipe(Effect.fromResult, Effect.flip);

    const large = yield* Pkg.bumpVersion({ version: "9007199254740992.0.0" }, "Patch").pipe(
      Effect.fromResult,
      Effect.flip
    );

    const invalid = yield* Pkg.bumpVersion(
      { version: "1.2.3" },
      { release: "PrePatch", identifier: "bad id" }
    ).pipe(Effect.fromResult, Effect.flip);

    assert.propertyVal(missing, "_tag", "InvalidVersion");
    assert.propertyVal(large, "_tag", "InvalidVersion");
    assert.propertyVal(invalid, "_tag", "InvalidVersion");
  })
);
