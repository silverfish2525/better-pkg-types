import * as Array from "effect/Array";
import * as Record from "effect/Record";

import { byField, sortBy, sortByName } from "./_sort";
import type { PackageJson } from "./package-json";

const mapFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
  "scripts",
] as const;

/**
 * Puts the documented fields in their usual order, then the other fields in the order they have.
 * Dependencies and scripts are sorted by name. The input is enumerable JSON data.
 *
 * @group package.json
 */
export function sortPackage<const Value extends PackageJson>(value: Value): Value;
export function sortPackage(value: PackageJson): PackageJson {
  const sortedMaps = Array.flatMap(
    mapFields,
    (
      name
    ): readonly (readonly [(typeof mapFields)[number], Readonly<Record<string, string>>])[] => {
      const map = value[name];

      return map === undefined ? [] : [[name, sortByName(map)] as const];
    }
  );

  return sortBy({ ...value, ...Record.fromEntries(sortedMaps) }, byField);
}
