import { existsSync, readFileSync, realpathSync, symlinkSync, mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { buildScript } from "../support/build-script.ts";
import { PACKAGE_ROOT, makeSite, runNodeScript, writeFiles } from "../support/node-script.ts";

type Outcome = {
    ok: boolean;
    errors?: string[];
    result?: { copied: number; stylesheets: number; images?: number; warnings: string[] };
};

const MAIN = { "templates/Main.jsx": "export default ({ content }) => <main dangerouslySetInnerHTML={{ __html: content }} />;" };

const site = async (files: Record<string, string>) => {
    const root = makeSite();
    await writeFiles(root, { ...MAIN, ...files });
    const read = (file: string) => readFileSync(path.join(root, "build", file), "utf8");
    const exists = (file: string) => existsSync(path.join(root, "build", file));
    const build = (config: unknown = {}, extra: Record<string, unknown> = {}) =>
        runNodeScript(root, buildScript(root, config, extra)) as Outcome;
    return { root, read, exists, build };
};

const installSass = (root: string) => {
    mkdirSync(path.join(root, "node_modules"), { recursive: true });
    symlinkSync(realpathSync(path.join(PACKAGE_ROOT, "node_modules/sass")), path.join(root, "node_modules/sass"));
};

describe("stylesheets", () => {
    it("bundles CSS imports, lowers nesting, keeps url()s, and prefixes appName", async () => {
        const { read, exists, build } = await site({
            "styles/app.css": '@import "./_base.css";\n.card { color: red; & .title { font-weight: bold; } background: url(/img/bg.png); }',
            "styles/_base.css": "body { margin: 0; }"
        });
        const outcome = build({ styles: "styles", appName: "site" });
        expect(outcome.ok).toBe(true);
        expect(outcome.result?.stylesheets).toBe(1);
        expect(read("site.app.css")).toBe(
            "body{margin:0}.card{color:red;background:url(/img/bg.png)}.card .title{font-weight:700}\n"
        );
        expect(exists("site._base.css")).toBe(false);
    });

    it("compiles SCSS with the site's own sass, collapsing repeated deprecations", async () => {
        const { root, read, build } = await site({
            "styles/app.scss": '@import "vars";\n@import "mixins";\n.a { color: $brand; @include pad; }',
            "styles/_vars.scss": "$brand: #ff0000;",
            "styles/_mixins.scss": "@mixin pad { padding: 1rem; }"
        });
        installSass(root);
        const outcome = build({ styles: "styles" });
        expect(outcome.errors ?? []).toEqual([]);
        expect(read("app.css")).toBe(".a{color:red;padding:1rem}\n");
        expect(outcome.result?.warnings).toEqual([
            expect.stringMatching(/app\.scss: Sass deprecation "import" ×2: Sass @import rules are deprecated/)
        ]);
    });

    it("fails with an install hint when a site has SCSS but no sass", async () => {
        const { exists, build } = await site({
            "content/index.md": "---\ntitle: Home\n---\n\nHi",
            "styles/app.scss": ".a { color: red; }"
        });
        const outcome = build({ styles: "styles" });
        expect(outcome.ok).toBe(false);
        expect(outcome.errors?.join("\n")).toMatch(/app\.scss is Sass, but this site doesn't have the "sass" package installed.*pnpm add -D sass/);
        expect(exists("index.html")).toBe(false);
    });

    it("reports CSS errors with their location and writes nothing", async () => {
        const { exists, build } = await site({
            "content/index.md": "---\ntitle: Home\n---\n\nHi",
            "styles/app.css": '/* header */\n@import "./_missing.css";\n.a { color: red; }'
        });
        const outcome = build({ styles: "styles" });
        expect(outcome.ok).toBe(false);
        expect(outcome.errors?.[1]).toMatch(/app\.css:2:\d+: Could not resolve "\.\/_missing\.css"/);
        expect(exists("index.html")).toBe(false);
    });

    it("surfaces esbuild warnings, such as a misplaced @import", async () => {
        const { build } = await site({ "styles/app.css": '.a { color: red; }\n@import "./_late.css";' });
        const outcome = build({ styles: "styles" });
        expect(outcome.ok).toBe(true);
        expect(outcome.result?.warnings).toEqual([expect.stringMatching(/app\.css:2:\d+: .*@import/)]);
    });
});

describe("public files", () => {
    it("copies everything verbatim, including extensionless files, and warns on collisions", async () => {
        const { read, build } = await site({
            "content/about.md": "---\ntitle: About\npermalink: /about.html\n---\n\nGenerated",
            "public/_redirects": "/old /new 301",
            "public/fonts/a.woff2": "font",
            "public/about.html": "from public"
        });
        const outcome = build();
        expect(outcome.ok).toBe(true);
        expect(read("_redirects")).toBe("/old /new 301");
        expect(read("fonts/a.woff2")).toBe("font");
        expect(read("about.html")).toBe("from public");
        expect(outcome.result?.warnings).toEqual([expect.stringMatching(/public\/about\.html replaces generated output/)]);
    });
});

describe("--images", () => {
    it("copies and resizes jpg/png, optimises svg, copies gif, and skips unknown formats", async () => {
        const { root, exists, build } = await site({
            "images/logo.svg": '<?xml version="1.0"?>\n<!-- comment -->\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
            "images/anim.gif": "GIF89a",
            "images/notes.txt": "nope"
        });
        const red = { width: 800, height: 400, channels: 3 as const, background: "red" };
        mkdirSync(path.join(root, "images/photos"), { recursive: true });
        await sharp({ create: red }).jpeg().toFile(path.join(root, "images/photos/cat.jpg"));
        await sharp({ create: red }).png().toFile(path.join(root, "images/chart.png"));

        const outcome = build({ imageSizes: [400, 100] }, { images: true });
        expect(outcome.errors ?? []).toEqual([]);
        expect(outcome.result?.images).toBe(8);
        expect(outcome.result?.warnings).toEqual([expect.stringMatching(/notes\.txt: unsupported image format/)]);

        const size = async (file: string) => {
            const { width, height } = await sharp(path.join(root, "build/images", file)).metadata();
            return `${width}x${height}`;
        };
        expect(await size("photos/cat.jpg")).toBe("800x400");
        expect(await size("photos/cat-400.jpg")).toBe("400x200");
        expect(await size("photos/cat-100.jpg")).toBe("100x50");
        expect(await size("chart-400.png")).toBe("400x200");
        expect(exists("images/anim.gif")).toBe(true);
        expect(readFileSync(path.join(root, "build/images/logo.svg"), "utf8")).toBe(
            '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10H0z"/></svg>'
        );
        expect(exists("images/notes.txt")).toBe(false);
    });

    it("doesn't touch images unless asked", async () => {
        const { exists, build } = await site({ "images/anim.gif": "GIF89a" });
        expect(build().result?.images).toBeUndefined();
        expect(exists("images/anim.gif")).toBe(false);
    });
});
