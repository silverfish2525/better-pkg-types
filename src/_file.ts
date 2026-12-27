import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import * as Errors from "./errors";

/** @stability unstable */
export const readText = Effect.fnUntraced(function* (path: string) {
  const fs = yield* FileSystem.FileSystem;

  const bytes = yield* fs.readFile(path);

  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
});

/** @stability unstable */
export const save = Effect.fnUntraced(function* (
  path: string,
  source: string | undefined,
  text: string
) {
  const fs = yield* FileSystem.FileSystem;

  const current = yield* readText(path).pipe(
    Effect.catchReasons("PlatformError", { NotFound: () => Effect.undefined })
  );

  if (current !== source) {
    return yield* Errors.FileChanged.make({ path });
  }

  return yield* fs.writeFileString(path, text);
});
