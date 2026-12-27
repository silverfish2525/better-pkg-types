export { readCatalogs, resolveCatalogRange } from "./catalog";

export type { Catalogs } from "./catalog";

export { bumpVersion } from "./version";

export type { VersionBump, VersionRelease } from "./version";

export type { WorkspaceDefinition, WorkspaceManager } from "./_workspace-definition";

export type { WorkspaceGraph } from "./_workspace-graph";

export type { WorkspacePackage } from "./_workspace-packages";

export { addDependency, removeDependency } from "./dependencies";

export type { DependencyType } from "./dependencies";

export type { Document } from "./document";

export {
  CircularExtends,
  DocumentFormat,
  DuplicatePackage,
  FileChanged,
  FileNotFound,
  InvalidContent,
  InvalidGitKey,
  InvalidSyntax,
  InvalidVersion,
  MissingCatalogEntry,
  UnsafeWrite,
  WorkspaceCycle,
} from "./errors";

export { findFurthestFile, findNearestFile } from "./find";

export type { FindOptions } from "./find";

export {
  findGitConfig,
  getGitConfigValue,
  getGitConfigValues,
  parseGitConfig,
  readGitConfig,
  setGitConfigValues,
  writeGitConfig,
} from "./git-config";

export type { GitConfig, GitConfigEntry } from "./git-config";

export { findInstalledPackage } from "./installed";

export { makePackage, readPackage, readPackageAs, updatePackage, writePackage } from "./package";

export type { ReadPackageOptions } from "./package";

export {
  ExportTarget,
  ImportTarget,
  PackageJson,
  PackageJsonFields,
  Version,
} from "./package-json";

export { resolveTsconfig } from "./resolve-tsconfig";

export type { ResolvedTsconfig } from "./resolve-tsconfig";

export { sortPackage } from "./sort-package";

export {
  makeTsconfig,
  readTsconfig,
  readTsconfigAs,
  updateTsconfig,
  writeTsconfig,
} from "./tsconfig";

export type { ReadTsconfigOptions } from "./tsconfig";

export { TsconfigFields, TsconfigJson } from "./tsconfig-json";

export {
  findLockfile,
  findWorkspace,
  readWorkspace,
  readWorkspacePackages,
  readWorkspaceGraph,
} from "./workspace";

export type { Workspace, WorkspaceMarker } from "./workspace";
