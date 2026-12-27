export type { Document } from "./document";

export {
  CircularExtends,
  DocumentFormat,
  FileChanged,
  FileNotFound,
  InvalidContent,
  InvalidGitKey,
  InvalidSyntax,
  UnsafeWrite,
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

export { findLockfile, findWorkspace } from "./workspace";

export type { Workspace, WorkspaceMarker } from "./workspace";
