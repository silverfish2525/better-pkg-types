# Credits

better-pkg-types is a rewrite for Effect of [pkg-types](https://github.com/unjs/pkg-types), by Pooya Parsa, Daniel Roe and its contributors. pkg-types is MIT licensed.

## Adopted upstream work

Each entry names the module that has the behaviour now. The code was written new for Effect.

- **@43081j** proposed dependency edits in issue [#238](https://github.com/unjs/pkg-types/issues/238). See `src/dependencies.ts`.
- **@pi0** proposed workspace utilities in issue [#117](https://github.com/unjs/pkg-types/issues/117). See `src/workspace.ts`.
- **@aa900031** proposed finding package manifests from workspace patterns and inferring Yarn from its lockfile in PR [#118](https://github.com/unjs/pkg-types/pull/118). See `src/workspace.ts` and `src/_workspace-definition.ts`.
- **@outslept** proposed separate definition, package and graph readers and linking dependency names that match workspace packages in PR [#247](https://github.com/unjs/pkg-types/pull/247). See `src/workspace.ts` and `src/_workspace-graph.ts`.

---

If your work is listed here and you'd prefer different attribution (name change, removal, additional link), please open an issue in this repository.
