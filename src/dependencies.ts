import * as Record from "effect/Record";
import type * as Schema from "effect/Schema";

import { applyDataLast } from "./_data-last";
import type { DataLastArguments } from "./_data-last";
import { setPackageField, sortByName } from "./_sort";
import type { AddedDependency, AddedDependencyMetadata } from "./_types";
import type { PackageJson } from "./package-json";

const fields = {
  Dev: "devDependencies",
  Optional: "optionalDependencies",
  OptionalPeer: "peerDependencies",
  Peer: "peerDependencies",
  Prod: "dependencies",
} as const;

/** Which dependency list to edit. */
export type DependencyType = keyof typeof fields;

interface RemoveOptions {
  readonly name: string;
  readonly type?: DependencyType;
}

interface AddOptions extends RemoveOptions {
  readonly range: string;
}

type AddResult<Options extends AddOptions> = Options extends AddOptions
  ? Options extends { readonly type: DependencyType }
    ? AddedToField<Options, Options["type"]>
    : PackageJson
  : never;

type AddedToField<Options extends AddOptions, Type> = Type extends DependencyType | undefined
  ? PackageJson &
      Readonly<
        Record<
          (typeof fields)[Type extends DependencyType ? Type : "Prod"],
          AddedDependency<Options["name"], Options["range"]>
        >
      > &
      (Type extends "OptionalPeer"
        ? {
            readonly peerDependenciesMeta: NonNullable<PackageJson["peerDependenciesMeta"]> &
              AddedDependencyMetadata<Options["name"]>;
          }
        : object)
  : never;

const regularFields = [fields.Prod, fields.Dev, fields.Optional] as const;

const without = <Value>(map: Readonly<Record<string, Value>>, name: string) =>
  sortByName<Value>(Record.remove<string, Value, string>(map, name));

const removeFrom = (
  value: PackageJson,
  field: (typeof fields)[DependencyType] | "peerDependenciesMeta",
  name: string
): PackageJson => {
  const map = value[field];

  if (map === undefined || !Record.has<string, PackageJson[string]>(map, name)) {
    return value;
  }

  const widenedMap: Readonly<Record<string, Schema.Json>> = map;

  if (Record.keys(widenedMap).length === 1) {
    const { [field]: _removed, ...rest } = value;

    return rest;
  }

  return field === "peerDependenciesMeta"
    ? setPackageField(
        value,
        field,
        without<Readonly<Record<string, Schema.Json>>>(value.peerDependenciesMeta ?? {}, name)
      )
    : setPackageField(value, field, without<string>(value[field] ?? {}, name));
};

/**
 * Adds or replaces a dependency. Production, development and optional dependencies
 * move between their three lists. Peers are separate.
 *
 * @group package.json
 */
export function addDependency<const Options extends AddOptions>(
  options: Options
): (value: PackageJson) => AddResult<Options>;
export function addDependency<const Options extends AddOptions>(
  value: PackageJson,
  options: Options
): AddResult<Options>;
export function addDependency(
  ...args: DataLastArguments<PackageJson, [options: AddOptions]>
): PackageJson | ((value: PackageJson) => PackageJson) {
  return applyDataLast(args, 1, add);
}

const add = (value: PackageJson, { name, range, type = "Prod" }: AddOptions): PackageJson => {
  const field = fields[type];

  let base = value;

  if (field !== fields.Peer) {
    for (const other of regularFields) {
      if (other !== field) {
        base = removeFrom(base, other, name);
      }
    }
  }

  const next = setPackageField(base, field, sortByName({ ...base[field], [name]: range }));

  if (type === "OptionalPeer") {
    const meta = next.peerDependenciesMeta ?? {};
    const entry = Record.has(meta, name) ? meta[name] : undefined;

    return setPackageField(
      next,
      "peerDependenciesMeta",
      sortByName({ ...meta, [name]: { ...entry, optional: true } })
    );
  }

  const meta = next.peerDependenciesMeta;

  if (type !== "Peer" || meta === undefined || !Record.has(meta, name)) {
    return next;
  }

  const { optional: _optional, ...entry } = meta[name] ?? {};

  return Record.isEmptyRecord(entry)
    ? removeFrom(next, "peerDependenciesMeta", name)
    : { ...next, peerDependenciesMeta: sortByName({ ...meta, [name]: entry }) };
};

/**
 * Removes a dependency from the selected list or from all lists when no type is supplied.
 * Removing a peer also removes its metadata.
 *
 * @group package.json
 */
export function removeDependency(options: RemoveOptions): (value: PackageJson) => PackageJson;
export function removeDependency(value: PackageJson, options: RemoveOptions): PackageJson;
export function removeDependency(
  ...args: DataLastArguments<PackageJson, [options: RemoveOptions]>
): PackageJson | ((value: PackageJson) => PackageJson) {
  return applyDataLast(args, 1, remove);
}

const remove = (value: PackageJson, { name, type }: RemoveOptions): PackageJson => {
  if (type === undefined) {
    let next = value;

    for (const field of [...regularFields, fields.Peer, "peerDependenciesMeta"] as const) {
      next = removeFrom(next, field, name);
    }

    return next;
  }

  const next = removeFrom(value, fields[type], name);

  return fields[type] === fields.Peer ? removeFrom(next, "peerDependenciesMeta", name) : next;
};
