import { describe, expect, it } from "vitest";

import { defaultConfig, mergeDeep, resolveConfig } from "../../src/config.ts";

describe("resolveConfig", () => {
    it("returns the v1 defaults for an empty config", () => {
        expect(resolveConfig({})).toEqual(defaultConfig());
        expect(resolveConfig({}).data.url).toBe("http://localhost:8080/");
    });

    it("deep-merges user data over defaults", () => {
        const config = resolveConfig({ in: "src/content", data: { title: "Site" } });
        expect(config.in).toBe("src/content");
        expect(config.out).toBe("build");
        expect(config.data).toEqual({ url: "http://localhost:8080/", title: "Site" });
    });

    it("replaces arrays rather than merging them", () => {
        expect(resolveConfig({ collections: ["series"] }).collections).toEqual(["series"]);
    });

    it("rejects non-object configs", () => {
        expect(() => resolveConfig([])).toThrow(/must be an object/);
    });
});

describe("mergeDeep", () => {
    it("doesn't mutate its inputs", () => {
        const target = { a: { b: 1 } };
        mergeDeep(target, { a: { c: 2 } });
        expect(target).toEqual({ a: { b: 1 } });
    });
});
