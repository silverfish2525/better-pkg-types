import * as Schema from "effect/Schema";

/** How a file is written. `Jsonc` is a `.json` file with comments or trailing commas. */
export const DocumentFormat = Schema.Literals(["Json", "Jsonc", "Json5", "Yaml"]);

export type DocumentFormat = typeof DocumentFormat.Type;

/**
 * No file with one of these names exists in the start directory or above it.
 *
 * @group errors
 */
export class FileNotFound extends Schema.TaggedError<
  FileNotFound,
  { readonly brand: unique symbol }
>()("FileNotFound", {
  from: Schema.String,
  names: Schema.Array(Schema.String),
}) {
  public override get message(): string {
    return `No ${this.names.join(" or ")} in "${this.from}" or a directory above it. Fix: pass a directory inside the project as "from".`;
  }
}

/**
 * The text of the file is not valid in its format.
 *
 * @group errors
 */
export class InvalidSyntax extends Schema.TaggedError<
  InvalidSyntax,
  { readonly brand: unique symbol }
>()("InvalidSyntax", {
  format: Schema.Union([DocumentFormat, Schema.Literal("GitConfig")]),
  path: Schema.String,
  reason: Schema.String,
}) {
  public override get message(): string {
    return `"${this.path}" is not valid ${this.format}: ${this.reason}`;
  }
}

/**
 * The file is valid text, but a field does not have the documented shape.
 *
 * @group errors
 */
export class InvalidContent extends Schema.TaggedError<
  InvalidContent,
  { readonly brand: unique symbol }
>()("InvalidContent", {
  path: Schema.String,
  reason: Schema.String,
}) {
  public override get message(): string {
    return `"${this.path}" has fields that do not match the schema:\n${this.reason}\nFix: correct these fields, or read only the fields you need with a schema of your own.`;
  }
}

/**
 * The new text would not say the same as the new value, so nothing was written. An example is a
 * change to a YAML value that comes from an anchor.
 *
 * @group errors
 */
export class UnsafeWrite extends Schema.TaggedError<
  UnsafeWrite,
  { readonly brand: unique symbol }
>()("UnsafeWrite", {
  path: Schema.String,
}) {
  public override get message(): string {
    return `"${this.path}" cannot be changed without damage, so nothing was written. Fix: edit this file by hand.`;
  }
}

/**
 * A `tsconfig.json` extends itself, directly or through other files.
 *
 * @group errors
 */
export class CircularExtends extends Schema.TaggedError<
  CircularExtends,
  { readonly brand: unique symbol }
>()("CircularExtends", {
  paths: Schema.Array(Schema.String),
}) {
  public override get message(): string {
    return `These files extend each other: ${this.paths.join(" -> ")}. Fix: remove one "extends".`;
  }
}

/**
 * A git config key is not `section.name` or `section.subsection.name`.
 *
 * @group errors
 */
export class InvalidGitKey extends Schema.TaggedError<
  InvalidGitKey,
  { readonly brand: unique symbol }
>()("InvalidGitKey", {
  key: Schema.String,
}) {
  public override get message(): string {
    return `"${this.key}" is not a git config key. Fix: use "section.name" or "section.subsection.name", such as "remote.origin.url".`;
  }
}

/**
 * The file changed since the last read.
 *
 * @group errors
 */
export class FileChanged extends Schema.TaggedError<
  FileChanged,
  { readonly brand: unique symbol }
>()("FileChanged", { path: Schema.String }) {
  public override get message(): string {
    return `"${this.path}" changed after it was read, so nothing was written. Fix: read it again and repeat the change.`;
  }
}

/**
 * A chain of workspace dependencies leads back to its first package.
 *
 * @group errors
 */
export class WorkspaceCycle extends Schema.TaggedError<
  WorkspaceCycle,
  { readonly brand: unique symbol }
>()("WorkspaceCycle", { names: Schema.Array(Schema.String) }) {
  public override get message(): string {
    return `Cyclic workspace dependencies: ${this.names.join(" -> ")}`;
  }
}

/**
 * Two workspace packages declare the same name.
 *
 * @group errors
 */
export class DuplicatePackage extends Schema.TaggedError<
  DuplicatePackage,
  { readonly brand: unique symbol }
>()("DuplicatePackage", { packageName: Schema.String, paths: Schema.Array(Schema.String) }) {
  public override get message(): string {
    return `Workspace package "${this.packageName}" appears in ${this.paths.join(" and ")}.`;
  }
}

/**
 * A catalog has no range for this package.
 *
 * @group errors
 */
export class MissingCatalogEntry extends Schema.TaggedError<
  MissingCatalogEntry,
  { readonly brand: unique symbol }
>()("MissingCatalogEntry", { catalog: Schema.String, packageName: Schema.String }) {
  public override get message(): string {
    return `Catalog "${this.catalog}" has no entry for "${this.packageName}".`;
  }
}

/**
 * A package version is missing or cannot be bumped.
 *
 * @group errors
 */
export class InvalidVersion extends Schema.TaggedError<
  InvalidVersion,
  { readonly brand: unique symbol }
>()("InvalidVersion", { reason: Schema.String }) {
  public override get message(): string {
    return this.reason;
  }
}
