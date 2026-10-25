import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { buildScript } from "../support/build-script.ts";
import { makeSite, runNodeScript, writeFiles } from "../support/node-script.ts";

type Outcome = {
    ok: boolean;
    errors?: string[];
    result?: { pages: number };
    probe?: Record<string, number>;
};

const TEMPLATES = {
    "templates/Main.jsx": `
        export default ({ content, page }) => {
            const probe = (globalThis.__testProbe ??= {});
            probe[page.url] = (probe[page.url] ?? 0) + 1;
            return <html><body><h1>{page.title}</h1><main dangerouslySetInnerHTML={{ __html: content }} /></body></html>;
        };
    `,
    "templates/Callout.jsx": `
        export default ({ title, children }) => <aside><b>{title}</b>{children}</aside>;
    `,
    "templates/_lib/shout.js": "export const shout = text => text.toUpperCase();",
    "node_modules/fake-pkg/package.json": JSON.stringify({ name: "fake-pkg", type: "module", exports: "./index.js" }),
    "node_modules/fake-pkg/index.js": "export const answer = 42;"
};

const build = async (files: Record<string, string>) => {
    const root = makeSite();
    await writeFiles(root, { ...TEMPLATES, ...files });
    const outcome = runNodeScript(root, buildScript(root, { data: { title: "My Site" } })) as Outcome;
    const read = (file: string) => readFileSync(path.join(root, "build", file), "utf8");
    return { outcome, read };
};

const body = (html: string) => html.match(/<main>([\s\S]*)<\/main>/)?.[1];

describe("MDX pages", () => {
    it("renders markdown, template components, and page/site as bare identifiers", async () => {
        const { outcome, read } = await build({
            "content/post.mdx": [
                "---",
                "title: Hello",
                "---",
                "",
                "# Heading",
                "",
                "{page.frontmatter.title} on {site.title}",
                "",
                "<Callout title={page.url}>",
                "  Some *emphasis*",
                "</Callout>"
            ].join("\n")
        });
        expect(outcome.ok).toBe(true);
        expect(body(read("post/index.html"))).toBe(
            '<h1 id="heading">Heading</h1>\n<p>Hello on My Site</p>\n<aside><b>/post/</b><p>Some <em>emphasis</em></p></aside>'
        );
    });

    it("supports ESM imports of site modules and npm packages", async () => {
        const { outcome, read } = await build({
            "content/imports.mdx": [
                "---",
                "title: Imports",
                "---",
                'import { shout } from "../templates/_lib/shout.js";',
                'import { answer } from "fake-pkg";',
                "",
                "Result: {shout('loud')} {answer}"
            ].join("\n")
        });
        expect(outcome.ok).toBe(true);
        expect(body(read("imports/index.html"))).toBe("<p>Result: LOUD 42</p>");
    });

    it("drops HTML comments, as MDX 1 did", async () => {
        const { outcome, read } = await build({
            "content/comments.mdx": "---\ntitle: C\n---\n\nBefore <!-- hidden --> after\n\n<!--\nblock\n-->\n\n```html\n<!-- shown -->\n```"
        });
        expect(outcome.ok).toBe(true);
        expect(body(read("comments/index.html"))).toBe(
            '<p>Before  after</p>\n\n<pre><code class="hljs language-html"><span class="hljs-comment">&lt;!-- shown --></span>\n</code></pre>'
        );
    });

    it("renders each page exactly once", async () => {
        const { outcome } = await build({
            "content/a.mdx": "---\ntitle: A\n---\n\nA",
            "content/b.md": "---\ntitle: B\n---\n\nB",
            "content/c.mdx": "---\ntitle: C\n---\n\nC"
        });
        expect(outcome.probe).toEqual({ "/a/": 1, "/b/": 1, "/c/": 1 });
    });

    it("reports syntax errors at the original line, despite the frontmatter", async () => {
        const { outcome } = await build({
            "content/broken.mdx": "---\ntitle: Broken\nlayout: Main\n---\n\nFine\n\nThen {1 +} breaks\n\nMore"
        });
        expect(outcome.ok).toBe(false);
        expect(outcome.errors?.[1]).toMatch(/broken\.mdx:8:\d+: /);
        expect(outcome.errors?.[1]).not.toMatch(/broken\.mdx: .*broken\.mdx/);
    });

    it("fails loudly when content uses a component that doesn't exist", async () => {
        const { outcome } = await build({ "content/missing.mdx": "---\ntitle: M\n---\n\n<Nope />" });
        expect(outcome.ok).toBe(false);
        expect(outcome.errors?.join("\n")).toMatch(/missing\.mdx: .*Nope/);
    });
});
