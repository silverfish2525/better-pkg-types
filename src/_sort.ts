import * as Array from "effect/Array";
import * as Order from "effect/Order";
import * as Record from "effect/Record";
import type * as Schema from "effect/Schema";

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
  "jsdelivr",
  "types",
  "typesVersions",
  "typings",
  "bin",
  "man",
  "directories",
  "gypfile",
  "files",
  "workspaces",
  "scripts",
  "config",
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

const fieldIndex = new Map<string, number>(fieldOrder.map((field, index) => [field, index]));

export const byField = Order.mapInput(
  Order.Number,
  ([name]: readonly [string, unknown]) => fieldIndex.get(name) ?? fieldOrder.length
);

const byName = Order.mapInput(Order.String, ([name]: readonly [string, unknown]) => name);

export const sortBy = <Value>(
  value: Readonly<Record<string, Value>>,
  order: Order.Order<readonly [string, unknown]>
): Record<string, Value> => Record.fromEntries(Array.sort(Record.toEntries(value), order));

export const sortByName = <Value>(value: Readonly<Record<string, Value>>): Record<string, Value> =>
  sortBy(value, byName);

type DependencyField =
  | "dependencies"
  | "devDependencies"
  | "optionalDependencies"
  | "peerDependencies"
  | "peerDependenciesMeta";

export const setPackageField = <Field extends DependencyField>(
  value: PackageJson,
  field: Field,
  next: NonNullable<PackageJson[NoInfer<Field>]>
): PackageJson => {
  const entry: readonly [Field, NonNullable<PackageJson[Field]>] = [field, next];
  const entries = Record.toEntries<string, Schema.Json>(value);
  const existing = entries.findIndex(([name]) => name === field);

  if (existing !== -1) {
    return Record.fromEntries(entries.map((item, index) => (index === existing ? entry : item)));
  }

  const index = entries.findIndex(
    ([name]) => (fieldIndex.get(name) ?? -1) > fieldOrder.indexOf(field)
  );

  return index === -1
    ? Record.fromEntries([...entries, entry])
    : Record.fromEntries([...entries.slice(0, index), entry, ...entries.slice(index)]);
};
