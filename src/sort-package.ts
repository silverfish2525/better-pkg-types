import * as Array from "effect/Array";
import * as Order from "effect/Order";
import * as Record from "effect/Record";

import type { PackageJson } from "./package-json";

const fieldOrder = [
  "$schema",
  "name",
  "version",
  "private",
  "description",
  "keywords",
  "homepage",
  "bugs",
  "repository",
  "funding",
  "license",
  "author",
  "contributors",
  "sideEffects",
  "type",
  "imports",
  "exports",
  "main",
  "module",
  "browser",
  "unpkg",
  "types",
  "typesVersions",
  "typings",
  "bin",
  "man",
  "files",
  "workspaces",
  "scripts",
  "resolutions",
  "overrides",
  "dependencies",
  "devDependencies",
  "dependenciesMeta",
  "peerDependencies",
  "peerDependenciesMeta",
  "optionalDependencies",
  "bundledDependencies",
  "bundleDependencies",
  "packageManager",
  "engines",
  "devEngines",
  "os",
  "cpu",
  "libc",
  "publishConfig",
] as const;

const mapFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
  "scripts",
] as const;

const byName = Order.mapInput(Order.String, ([name]: readonly [string, unknown]) => name);

const fieldIndex = new Map<string, number>(fieldOrder.map((field, index) => [field, index]));

const byField = Order.mapInput(
  Order.Number,
  ([name]: readonly [string, unknown]) => fieldIndex.get(name) ?? fieldOrder.length
);

const sortBy = <Value>(
  value: Readonly<Record<string, Value>>,
  order: Order.Order<readonly [string, unknown]>
): Record<string, Value> => Record.fromEntries(Array.sort(Record.toEntries(value), order));

/**
 * Puts the documented fields in their usual order, then the other fields in the order they have.
 * Dependencies and scripts are sorted by name.
 *
 * @group package.json
 */
export function sortPackage<const Value extends PackageJson>(value: Value): Value;
export function sortPackage(value: PackageJson): PackageJson {
  const sortedMaps = Array.flatMap(mapFields, (name) => {
    const map = value[name];

    return map === undefined ? [] : [[name, sortBy(map, byName)] as const];
  });

  return sortBy({ ...value, ...Record.fromEntries(sortedMaps) }, byField);
}
