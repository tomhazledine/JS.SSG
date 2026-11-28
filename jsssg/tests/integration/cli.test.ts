import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, symlinkSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { makeSite, PACKAGE_ROOT, writeFiles } from "../support/node-script.ts";

const CLI = path.join(PACKAGE_ROOT, "dist/cli.js");

const SITE = {
    "content/index.md": "---\ntitle: Home\n---\n\nHello *there*",
    "templates/Main.jsx": "export default ({ content }) => <main dangerouslySetInnerHTML={{ __html: content }} />;"
};

const site = async (files: Record<string, string> = {}) => {
    const root = makeSite();
    await writeFiles(root, { ...SITE, ...files });
    const run = (...args: string[]) => {
        const result = spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: "utf8" });
        return { code: result.status, stdout: result.stdout, stderr: result.stderr };
    };
    const read = (file: string) => readFileSync(path.join(root, file), "utf8");
    const exists = (file: string) => existsSync(path.join(root, file));
    return { root, run, read, exists };
};

describe("CLI flags", () => {
    it("prints help and the version", async () => {
        const { run } = await site();
        const help = run("--help");
        expect(help.code).toBe(0);
        expect(help.stdout).toMatch(/^Usage: jsssg \[options\]/);
        expect(run("--version").stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    });

    it.each([
        ["an unknown flag", ["--bogus"], "Unknown option '--bogus'"],
        ["a v1-style dashless flag", ["serve"], "Unexpected argument 'serve'"],
        ["a single-dash flag", ["-serve"], "Unknown option '-s'"],
        ["a bad port", ["--serve", "--port=abc"], "Invalid --port=abc"]
    ])("rejects %s with exit code 2 and builds nothing", async (_name, args, message) => {
        const { run, exists } = await site();
        const result = run(...args);
        expect(result.code).toBe(2);
        expect(result.stderr).toContain(message);
        expect(exists("build")).toBe(false);
    });
});

describe("config files", () => {
    it("prefers jsssg.config.ts, warning about the files it ignores", async () => {
        const { run, read } = await site({
            "jsssg.config.ts": "const out: string = 'from-ts';\nexport default { out };",
            "jsssg.config.js": "export default { out: 'from-js' };",
            "config.json": JSON.stringify({ out: "from-json" })
        });
        const result = run();
        expect(result.code).toBe(0);
        expect(result.stderr).toContain("Using jsssg.config.ts; ignoring jsssg.config.js and config.json");
        expect(read("from-ts/index.html")).toContain("Hello <em>there</em>");
    });

    it("reads jsssg.config.js quietly", async () => {
        const { run, exists } = await site({ "jsssg.config.js": "export default { out: 'dist' };" });
        const result = run();
        expect(result).toMatchObject({ code: 0, stderr: "" });
        expect(exists("dist/index.html")).toBe(true);
    });

    it("still reads config.json, with a deprecation warning", async () => {
        const { run, exists } = await site({ "config.json": JSON.stringify({ out: "dist" }) });
        const result = run();
        expect(result.code).toBe(0);
        expect(result.stderr).toContain("config.json is deprecated: move it to jsssg.config.js");
        expect(exists("dist/index.html")).toBe(true);
    });

    it("fails when a JS config doesn't default-export an object", async () => {
        const { run } = await site({ "jsssg.config.js": "export default () => ({});" });
        const result = run();
        expect(result.code).toBe(1);
        expect(result.stderr).toContain("must default-export the config object");
    });

    it("takes transformStyles and Markdown plugin functions from JS config", async () => {
        const { root, run, read } = await site({
            "styles/app.css": ".a { color: red; }",
            "jsssg.config.js": `
                import postcss from "postcss";
                // A PostCSS plugin run by real PostCSS: sets every colour to blue.
                const blueify = () => ({
                    postcssPlugin: "blueify",
                    Declaration: { color: decl => { decl.value = "blue"; } }
                });
                blueify.postcss = true;
                const shout = () => tree => {
                    const visit = node => {
                        if (node.type === "text") node.value = node.value.toUpperCase();
                        node.children?.forEach(visit);
                    };
                    visit(tree);
                };
                export default {
                    styles: "styles",
                    transformStyles: async (css, { file }) =>
                        (await postcss([blueify]).process(css, { from: file })).css,
                    markdown: { remarkPlugins: [shout] }
                };
            `
        });
        await mkdir(path.join(root, "node_modules"), { recursive: true });
        symlinkSync(path.join(PACKAGE_ROOT, "node_modules/postcss"), path.join(root, "node_modules/postcss"));

        const result = run();
        expect(result.stderr).toBe("");
        expect(result.code).toBe(0);
        expect(read("build/app.css")).toContain(".a{color:#00f}");
        expect(read("build/index.html")).toContain("HELLO <em>THERE</em>");
    });
});

describe("build failures", () => {
    it("reports every broken page, exits 1, and writes nothing", async () => {
        const { run, exists } = await site({
            "content/one.md": "---\nlayout: Broken\n---\n\nOne",
            "content/two.md": "---\nlayout: Broken\n---\n\nTwo",
            "templates/Broken.jsx": "export default () => { throw new Error('template exploded'); };"
        });
        const result = run();
        expect(result.code).toBe(1);
        expect(result.stdout).not.toContain("Site generated");
        expect(result.stderr).toContain("Build failed: 2 error(s) while rendering pages");
        expect(result.stderr).toMatch(/content\/one\.md: template exploded/);
        expect(result.stderr).toMatch(/content\/two\.md: template exploded/);
        expect(exists("build")).toBe(false);
    });
});

describe("--clean", () => {
    it("empties the output dir before writing, keeping images unless --images", async () => {
        const { run, exists } = await site({
            "build/stale/index.html": "old page",
            "build/images/photo.jpg": "kept"
        });
        const result = run("--clean");
        expect(result.code).toBe(0);
        expect(exists("build/stale")).toBe(false);
        expect(exists("build/images/photo.jpg")).toBe(true);
        expect(exists("build/index.html")).toBe(true);
    });

    it("leaves stale output alone without --clean", async () => {
        const { run, exists } = await site({ "build/stale/index.html": "old page" });
        expect(run().code).toBe(0);
        expect(exists("build/stale/index.html")).toBe(true);
    });

    it("refuses to clean an output dir that contains the site", async () => {
        const { run, exists } = await site({ "jsssg.config.js": "export default { out: '.' };" });
        const result = run("--clean");
        expect(result.code).toBe(1);
        expect(result.stderr).toMatch(/Refusing to clean .*: it contains/);
        expect(exists("content/index.md")).toBe(true);
    });

    it("leaves the output untouched when the build fails", async () => {
        const { run, exists } = await site({
            "build/old/index.html": "still here",
            "templates/Main.jsx": "export default () => { throw new Error('nope'); };"
        });
        expect(run("--clean").code).toBe(1);
        expect(exists("build/old/index.html")).toBe(true);
    });
});
