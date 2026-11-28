import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { findConfigFiles, loadConfigFile } from "../../src/config-file.ts";

const dirWith = (...files: string[]) => {
    const dir = mkdtempSync(path.join(tmpdir(), "jsssg-config-"));
    for (const file of files) writeFileSync(path.join(dir, file), file.endsWith(".json") ? "{}" : "export default {};");
    return dir;
};

describe("config file resolution", () => {
    it("orders jsssg.config.ts, then jsssg.config.js, then config.json", async () => {
        expect(await findConfigFiles(dirWith("config.json", "jsssg.config.js", "jsssg.config.ts"))).toEqual([
            "jsssg.config.ts",
            "jsssg.config.js",
            "config.json"
        ]);
        expect(await findConfigFiles(dirWith("config.json", "jsssg.config.js"))).toEqual([
            "jsssg.config.js",
            "config.json"
        ]);
    });

    it("doesn't read jsssg.config.json", async () => {
        expect(await findConfigFiles(dirWith("jsssg.config.json"))).toEqual([]);
    });

    it("falls back to the defaults when there's no config file", async () => {
        expect(await loadConfigFile(dirWith())).toEqual({ file: null, config: {}, warnings: [] });
    });

    it("reports invalid JSON with the file name", async () => {
        const dir = dirWith();
        writeFileSync(path.join(dir, "config.json"), "{ nope");
        await expect(loadConfigFile(dir)).rejects.toThrow(/config\.json: /);
    });
});
