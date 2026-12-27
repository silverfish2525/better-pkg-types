import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { applyDataLast } from "./_data-last";
import type { DataLastArguments } from "./_data-last";
import * as Search from "./_search";
import type { CatalogRangeResult } from "./_types";
import { definitionNames, findDefinition } from "./_workspace-definition";
import * as Document from "./document";
import { FileNotFound, InvalidContent, MissingCatalogEntry } from "./errors";

const Entries = Schema.Record(Schema.String, Schema.String);

const CatalogFields = Schema.Struct({
  catalog: Schema.optionalKey(Entries),
  catalogs: Schema.optionalKey(Schema.Record(Schema.String, Entries)),
});

const BunFields = Schema.Struct({
  ...CatalogFields.fields,
  workspaces: Schema.optionalKey(Schema.Union([CatalogFields, Schema.Array(Schema.String)])),
});

/** The default and named dependency catalogs of a workspace. */
export interface Catalogs {
  readonly default: Readonly<Record<string, string>>;
  readonly named: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

const combine = (fields: typeof CatalogFields.Type): Catalogs => {
  const named = fields.catalogs ?? {};

  return {
    default: fields.catalog ?? Option.getOrElse(Record.get(named, "default"), () => ({})),
    named: Record.remove(named, "default"),
  };
};

/**
 * Reads the workspace dependency catalogs for pnpm, Bun or Yarn.
 *
 * @group workspace
 * @stability unstable
 */
export const readCatalogs = Effect.fn("readCatalogs")(function* (options: Search.FindOptions = {}) {
  const found = yield* findDefinition(options);

  const workspace = yield* Effect.fromOption(found, () =>
    FileNotFound.make({ from: String(options.from ?? "."), names: definitionNames })
  );

  if (workspace.manager === "Pnpm" && workspace.file.endsWith("pnpm-workspace.yaml")) {
    const fields = yield* Document.readAs(workspace.file, CatalogFields);

    if (fields.catalog !== undefined && Record.has(fields.catalogs ?? {}, "default")) {
      return yield* InvalidContent.make({
        path: workspace.file,
        reason: 'Define the default catalog in either "catalog" or "catalogs.default".',
      });
    }

    return combine(fields);
  }

  if (workspace.manager === "Bun") {
    const fields = yield* Document.readAs(workspace.file, BunFields);

    const nested = Schema.is(CatalogFields)(fields.workspaces) ? fields.workspaces : undefined;

    return combine({ ...fields, ...nested });
  }

  if (workspace.manager === "Yarn") {
    const file = yield* Search.findFileIn(workspace.directory, ".yarnrc.yml");

    if (Option.isSome(file)) {
      const fields = yield* Document.readAs(file.value, CatalogFields);

      return combine(fields);
    }
  }

  return combine({});
});

interface ResolveOptions<Range extends string = string> {
  readonly name: string;
  readonly range: Range;
}

const resolve = (
  catalogs: Catalogs,
  { name, range }: ResolveOptions
): Result.Result<string, MissingCatalogEntry> => {
  if (!range.startsWith("catalog:")) {
    return Result.succeed(range);
  }

  const catalog = range.slice("catalog:".length).trim() || "default";

  const entries =
    catalog === "default"
      ? catalogs.default
      : Option.getOrUndefined(Record.get(catalogs.named, catalog));

  const value = entries === undefined ? Option.none() : Record.get(entries, name);

  return Result.fromOption(value, () => MissingCatalogEntry.make({ catalog, packageName: name }));
};

/**
 * Resolves a catalog reference by dependency name. Other ranges pass through unchanged.
 *
 * @group workspace
 */
export function resolveCatalogRange<const Range extends string>(
  options: ResolveOptions<Range>
): (catalogs: Catalogs) => CatalogRangeResult<Range>;
export function resolveCatalogRange<const Range extends string>(
  catalogs: Catalogs,
  options: ResolveOptions<Range>
): CatalogRangeResult<Range>;
export function resolveCatalogRange(
  ...args: DataLastArguments<Catalogs, [options: ResolveOptions]>
):
  | Result.Result<string, MissingCatalogEntry>
  | ((catalogs: Catalogs) => Result.Result<string, MissingCatalogEntry>) {
  return applyDataLast(args, 1, resolve);
}
