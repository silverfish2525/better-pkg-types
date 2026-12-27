import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as Record from "effect/Record";
import * as Result from "effect/Result";

import { dependencyFields } from "./_workspace-packages";
import type { WorkspacePackage } from "./_workspace-packages";
import { DuplicatePackage, WorkspaceCycle } from "./errors";

/** Direct links between named workspace packages and their dependency order. */
export interface WorkspaceGraph {
  readonly packages: ReadonlyMap<string, WorkspacePackage>;
  readonly dependenciesOf: (name: string) => Option.Option<readonly string[]>;
  readonly dependentsOf: (name: string) => Option.Option<readonly string[]>;
  readonly order: Result.Result<readonly string[], WorkspaceCycle>;
}

const targetOf = (
  path: Path.Path,
  directory: string,
  namesByDirectory: ReadonlyMap<string, string>,
  name: string,
  range: string
) => {
  if (!range.startsWith("workspace:")) {
    return name;
  }

  const spec = range.slice("workspace:".length);

  if (spec.startsWith("./") || spec.startsWith("../")) {
    return namesByDirectory.get(path.resolve(directory, spec));
  }

  const separator = spec.lastIndexOf("@");

  return separator > 0 ? spec.slice(0, separator) : name;
};

const sortGraph = (
  dependencies: ReadonlyMap<string, readonly string[]>,
  dependents: ReadonlyMap<string, readonly string[]>
) => {
  const pending = new Map(
    dependencies.entries().map(([name, deps]) => [name, deps.length] as const)
  );

  const ready = pending
    .entries()
    .filter(([, count]) => count === 0)
    .map(([name]) => name)
    .toArray()
    .toSorted(Order.flip(Order.String));

  const order: string[] = [];

  for (let name = ready.pop(); name !== undefined; name = ready.pop()) {
    order.push(name);
    pending.delete(name);

    for (const dependent of dependents.get(name) ?? []) {
      const count = (pending.get(dependent) ?? 0) - 1;

      pending.set(dependent, count);

      if (count === 0) {
        const index = ready.findIndex((candidate) => Order.String(candidate, dependent) < 0);

        ready.splice(index === -1 ? ready.length : index, 0, dependent);
      }
    }
  }

  if (pending.size === 0) {
    return Result.succeed(order);
  }

  // Each remaining package has a remaining dependency. Following these links reaches a cycle.
  const walk: string[] = [];
  const visited = new Map<string, number>();

  for (
    let name = pending.keys().next().value;
    name !== undefined;
    name = dependencies.get(name)?.find((dep) => pending.has(dep))
  ) {
    const firstVisit = visited.get(name);

    if (firstVisit !== undefined) {
      return Result.fail(WorkspaceCycle.make({ names: [...walk.slice(firstVisit), name] }));
    }

    visited.set(name, walk.length);
    walk.push(name);
  }

  return Result.fail(WorkspaceCycle.make({ names: walk }));
};

/** @stability unstable */
export const buildGraph = Effect.fnUntraced(function* (members: readonly WorkspacePackage[]) {
  const path = yield* Path.Path;
  const packages = new Map<string, WorkspacePackage>();
  const namesByDirectory = new Map<string, string>();

  for (const pkg of members) {
    if (Option.isSome(pkg.name)) {
      const name = pkg.name.value;
      const previous = packages.get(name);

      if (previous !== undefined) {
        return yield* DuplicatePackage.make({
          packageName: name,
          paths: [previous.path, pkg.path],
        });
      }

      packages.set(name, pkg);
      namesByDirectory.set(pkg.directory, name);
    }
  }

  const dependencies = new Map<string, readonly string[]>();
  const dependents = new Map<string, string[]>();
  const sorted = [...packages].toSorted(([left], [right]) => Order.String(left, right));

  for (const [name, pkg] of sorted) {
    const targets = new Set<string>();

    for (const field of dependencyFields) {
      const list = pkg.dependencies[field] ?? {};

      for (const [alias, range] of Record.toEntries(list)) {
        const target = targetOf(path, pkg.directory, namesByDirectory, alias, range);

        if (target !== undefined && target !== name && packages.has(target)) {
          targets.add(target);
        }
      }
    }

    dependencies.set(name, [...targets].toSorted(Order.String));

    for (const target of targets) {
      const reverse = dependents.get(target) ?? [];

      reverse.push(name);
      dependents.set(target, reverse);
    }
  }

  const graph: WorkspaceGraph = {
    packages,
    dependenciesOf: (name) => Option.fromNullishOr(dependencies.get(name)),
    dependentsOf: (name) =>
      Option.map(Option.fromNullishOr(dependencies.get(name)), () => dependents.get(name) ?? []),
    order: sortGraph(dependencies, dependents),
  };

  return graph;
});
