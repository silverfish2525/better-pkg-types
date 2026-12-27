import * as Array from "effect/Array";
import * as Effect from "effect/Effect";

import * as Search from "./_search";

export { findNearestFile } from "./_search";

export type { FindOptions } from "./_search";

/**
 * Finds the file with one of these names that is furthest above the start directory.
 *
 * @group find
 * @stability unstable
 */
export const findFurthestFile = Effect.fn("findFurthestFile")(function* <const Name extends string>(
  names: readonly Name[],
  options: Search.FindOptions = {}
) {
  const { directories, toPaths } = yield* Search.candidatesFrom(names, options);

  return yield* Effect.findFirst(Array.reverse(directories).flatMap(toPaths), Search.isFile);
});
