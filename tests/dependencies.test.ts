import * as Record from "effect/Record";
import { describe, expect, it } from "vite-plus/test";

import { addDependency, removeDependency } from "../src/index";

describe("dependency edits", () => {
  it("moves production, development and optional dependencies while keeping peers", () => {
    const input = {
      z: true,
      dependencies: { pkg: "old" },
      peerDependencies: { pkg: "^1" },
      optionalDependencies: { pkg: "old", zebra: "*" },
      a: true,
    };

    const dev = addDependency(input, { name: "pkg", range: "^2", type: "Dev" });

    expect(dev).toStrictEqual({
      z: true,
      peerDependencies: { pkg: "^1" },
      optionalDependencies: { zebra: "*" },
      a: true,
      devDependencies: { pkg: "^2" },
    });
    expect(Record.keys(dev).filter((name) => name !== "devDependencies")).toStrictEqual([
      "z",
      "peerDependencies",
      "optionalDependencies",
      "a",
    ]);

    const optional = addDependency({ name: "pkg", range: "^3", type: "Optional" })(dev);

    expect(Record.keys(optional.optionalDependencies)).toStrictEqual(["pkg", "zebra"]);
    expect(optional).not.toHaveProperty("devDependencies");
    expect(addDependency(optional, { name: "pkg", range: "^4" }).dependencies).toStrictEqual({
      pkg: "^4",
    });
    expect(input.dependencies).toStrictEqual({ pkg: "old" });
  });

  it("places new dependency fields without reordering existing fields", () => {
    const value = { name: "pkg", custom: false, scripts: {}, engines: {} };
    const added = addDependency(value, { name: "pkg", range: "1", type: "OptionalPeer" });
    const required = addDependency(added, { name: "other", range: "2", type: "Peer" });

    expect(Record.keys(added)).toStrictEqual([
      "name",
      "custom",
      "scripts",
      "peerDependencies",
      "peerDependenciesMeta",
      "engines",
    ]);
    expect(required.peerDependenciesMeta).toStrictEqual(added.peerDependenciesMeta);
  });

  it("preserves metadata when toggling optional peers and removes empty entries", () => {
    const input = { peerDependenciesMeta: { pkg: { custom: true }, other: { optional: true } } };
    const optional = addDependency(input, { name: "pkg", range: "1", type: "OptionalPeer" });

    expect(optional.peerDependenciesMeta).toStrictEqual({
      other: { optional: true },
      pkg: { custom: true, optional: true },
    });

    const peer = addDependency(optional, { name: "pkg", range: "2", type: "Peer" });

    expect(peer.peerDependenciesMeta).toStrictEqual(input.peerDependenciesMeta);
    expect(
      addDependency(peer, { name: "other", range: "3", type: "Peer" }).peerDependenciesMeta
    ).toStrictEqual({ pkg: { custom: true } });
    expect(addDependency({}, { name: "a", range: "3", type: "Peer" })).toStrictEqual({
      peerDependencies: { a: "3" },
    });
    expect(removeDependency({ name: "pkg", type: "OptionalPeer" })(optional)).toStrictEqual({
      peerDependenciesMeta: { other: { optional: true } },
    });
  });

  it("treats __proto__ as a dependency key in both peer lists", () => {
    const name = ["__", "proto", "__"].join("");
    const added = addDependency({}, { name, range: "1", type: "OptionalPeer" });

    expect(Record.keys(added.peerDependencies)).toStrictEqual(["__proto__"]);
    expect(added.peerDependencies[name]).toBe("1");
    expect(Record.keys(added.peerDependenciesMeta)).toStrictEqual(["__proto__"]);
    expect(added.peerDependenciesMeta[name]).toStrictEqual({ optional: true });
    expect(removeDependency(added, { name })).toStrictEqual({});
  });

  it("removes one selected dependency and preserves other lists", () => {
    const input = { dependencies: { a: "1" }, devDependencies: { a: "2", z: "*" } };

    expect(removeDependency(input, { name: "a", type: "Dev" })).toStrictEqual({
      dependencies: { a: "1" },
      devDependencies: { z: "*" },
    });
    expect(removeDependency(input, { name: "a" })).toStrictEqual({ devDependencies: { z: "*" } });
    expect(removeDependency(input, { name: "missing" })).toBe(input);
  });
});
