import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";
import * as Record from "effect/Record";

import { sortPackage } from "../src/index";

const mapKeys = (map: Readonly<Record<string, string>> | undefined) =>
  Option.map(Option.fromNullishOr(map), Record.keys);

describe("sortPackage", () => {
  it("sorts known fields and maps by code unit while preserving unknown order and the input", () => {
    const unsorted = Object.freeze({ z: "last", Z: "first", a: "middle" });

    const value = Object.freeze({
      zebra: true,
      peerDependencies: unsorted,
      optionalDependencies: unsorted,
      dependencies: unsorted,
      scripts: unsorted,
      alpha: false,
      name: "demo",
    });

    const sorted = sortPackage(value);

    assert.deepStrictEqual(Record.keys(sorted), [
      "name",
      "scripts",
      "dependencies",
      "peerDependencies",
      "optionalDependencies",
      "zebra",
      "alpha",
    ]);

    for (const key of [
      "scripts",
      "dependencies",
      "peerDependencies",
      "optionalDependencies",
    ] as const) {
      assert.deepStrictEqual(mapKeys(sorted[key]), Option.some(["Z", "a", "z"]));
    }

    assert.deepStrictEqual(Record.keys(unsorted), ["z", "Z", "a"]);
    assert.deepStrictEqual(Record.keys(value), [
      "zebra",
      "peerDependencies",
      "optionalDependencies",
      "dependencies",
      "scripts",
      "alpha",
      "name",
    ]);
    assert.deepStrictEqual(sortPackage({ devDependencies: unsorted }), {
      devDependencies: unsorted,
    });
    assert.deepStrictEqual(
      mapKeys(sortPackage({ devDependencies: unsorted }).devDependencies),
      Option.some(["Z", "a", "z"])
    );
  });
});
