/// <reference types="vite-plus/client" />

import * as Record from "effect/Record";
import { assert, describe, it } from "vite-plus/test";

describe("yaml imports", () => {
  it("keeps YAML editor imports out of the static source graph", () => {
    const sources = import.meta.glob<string>("../src/**/*.ts", {
      eager: true,
      import: "default",
      query: "?raw",
    });

    const yaml = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']yaml(?:\/[^"']*)?["']/u;

    const staticEditor =
      /(?:\bfrom\s*|\bimport\s*|\brequire\s*\(\s*)["'][^"']*\/_edit-yaml(?:\.[^"']*)?["']/u;

    assert.deepEqual(
      Record.toEntries(sources)
        .filter(([, source]) => yaml.test(source))
        .map(([path]) => path),
      ["../src/_edit-yaml.ts"]
    );
    assert.deepEqual(
      Record.toEntries(sources)
        .filter(([, source]) => staticEditor.test(source))
        .map(([path]) => path),
      []
    );
  });
});
