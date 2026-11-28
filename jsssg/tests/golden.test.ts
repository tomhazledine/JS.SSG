import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// @ts-expect-error: plain-JS tooling module without type declarations
import { comparable, compareDirs, matcher } from "./golden/diff.mjs";
import { BUILD_URL } from "./support/build-script.ts";
import { makeSite, runNodeScript } from "./support/node-script.ts";

type Entry = { reason: string; sha256?: string; masks?: string[] };
type SiteManifest = { pending: Record<string, string>; accepted: Record<string, Entry> };

const REPO = path.resolve(import.meta.dirname, "../..");
const GOLDEN = path.join(import.meta.dirname, "golden");
const manifest: Record<string, SiteManifest> = JSON.parse(
    readFileSync(path.join(GOLDEN, "accepted.json"), "utf8")
);

const CONFIG_FILE_URL = new URL("../dist/config-file.js", import.meta.url).href;

// Builds a site with its own config file (as the CLI would), writing to `out`.
const goldenBuildScript = (siteDir: string, out: string) => `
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

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const mask = (text: string, masks: string[]) =>
    masks.reduce((current, pattern) => current.replace(new RegExp(pattern, "g"), "«masked»"), text);

const isAccepted = (entry: Entry, file: string, expectedDir: string, actualDir: string) => {
    const actual = comparable(file, readFileSync(path.join(actualDir, file)));
    // Masks on a pinned entry blank volatile values (e.g. the version) before hashing.
    if (entry.sha256) return sha256(mask(actual, entry.masks ?? [])) === entry.sha256;
    const expected = comparable(file, readFileSync(path.join(expectedDir, file)));
    return mask(expected, entry.masks ?? []) === mask(actual, entry.masks ?? []);
};

describe.each(["docs", "example"])("%s matches its v1 golden output", site => {
    it("has no unaccepted differences", async () => {
        const siteDir = path.join(REPO, site);
        const out = makeSite();
        const outcome = runNodeScript(siteDir, goldenBuildScript(siteDir, out)) as {
            ok: boolean;
            errors?: string[];
        };
        expect(outcome.errors ?? []).toEqual([]);

        const { pending, accepted } = manifest[site]!;
        const isPending = matcher(Object.keys(pending));
        const expectedDir = path.join(GOLDEN, site);
        const result = await compareDirs(expectedDir, out);

        const problems: string[] = [
            ...result.missing.filter((f: string) => !isPending(f)).map((f: string) => `missing  ${f}`),
            ...result.extra.filter((f: string) => !isPending(f)).map((f: string) => `extra    ${f}`)
        ];
        const changed = new Set<string>();
        for (const difference of result.changed) {
            const { file } = difference;
            changed.add(file);
            if (isPending(file)) continue;
            const entry = accepted[file];
            if (!entry) {
                problems.push(`changed  ${file}\n  - ${difference.expected ?? ""}\n  + ${difference.actual ?? ""}`);
            } else if (!isAccepted(entry, file, expectedDir, out)) {
                problems.push(`changed  ${file} beyond its accepted difference (${entry.reason})`);
            }
        }
        for (const file of Object.keys(accepted)) {
            if (!changed.has(file)) problems.push(`stale    ${file} now matches v1; remove its acceptance`);
        }

        expect(problems, problems.join("\n")).toEqual([]);
    });
});
