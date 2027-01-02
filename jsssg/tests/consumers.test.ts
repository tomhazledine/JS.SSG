import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { BUILD_URL } from "./support/build-script.ts";
import { makeSite, runNodeScript } from "./support/node-script.ts";

const REPO = path.resolve(import.meta.dirname, "../..");
const CONFIG_FILE_URL = new URL("../dist/config-file.js", import.meta.url).href;

// Builds a site with its own config file (as the CLI would), writing to `out`.
const consumerBuildScript = (siteDir: string, out: string) => `
    const { build } = await import(${JSON.stringify(BUILD_URL)});
    const { loadConfigFile } = await import(${JSON.stringify(CONFIG_FILE_URL)});
    const flatten = error => error instanceof AggregateError
        ? [error.message, ...error.errors.flatMap(flatten)]
        : [error.message];
    try {
        const { config } = await loadConfigFile(${JSON.stringify(siteDir)});
        await build({ root: ${JSON.stringify(siteDir)}, config: { ...config, out: ${JSON.stringify(out)} } });
        console.log(JSON.stringify({ ok: true }));
    } catch (error) {
        console.log(JSON.stringify({ ok: false, errors: flatten(error) }));
    }
`;

// The reference consumers (SPEC §7): both must build from the repo as-is.
describe.each(["docs", "example"])("the %s site", site => {
    it("builds without errors", () => {
        const siteDir = path.join(REPO, site);
        const out = makeSite();
        const outcome = runNodeScript(
            siteDir,
            consumerBuildScript(siteDir, out)
        ) as {
            ok: boolean;
            errors?: string[];
        };
        expect(outcome.errors ?? []).toEqual([]);
        for (const file of [
            "index.html",
            "feed.xml",
            "sitemap.xml",
            "search-data.json"
        ]) {
            expect(existsSync(path.join(out, file)), file).toBe(true);
        }
    });
});
