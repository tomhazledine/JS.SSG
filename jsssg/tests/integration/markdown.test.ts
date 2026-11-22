import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { buildScript } from "../support/build-script.ts";
import { makeSite, runNodeScript, writeFiles } from "../support/node-script.ts";

const INDEX_URL = new URL("../../dist/index.js", import.meta.url).href;

type Outcome = { ok: boolean; errors?: string[] };

const plugin = (name: string, source: string) => ({
    [`node_modules/${name}/package.json`]: JSON.stringify({ name, type: "module", exports: "./index.js" }),
    [`node_modules/${name}/index.js`]: source
});

// Site plugins, installed as the site's own dependencies.
const PLUGINS = {
    // Async: only works where the pipeline runs asynchronously.
    ...plugin(
        "rehype-async-note",
        `export default () => async tree => {
            await new Promise(resolve => setTimeout(resolve, 1));
            tree.children.push({ type: "element", tagName: "p", properties: {}, children: [{ type: "text", value: "async plugin ran" }] });
        };`
    ),
    // Takes options: replaces "TOKEN" in text.
    ...plugin(
        "remark-token",
        `const visit = (node, fn) => { fn(node); node.children?.forEach(child => visit(child, fn)); };
        export default ({ value }) => tree => visit(tree, node => {
            if (node.type === "text") node.value = node.value.replaceAll("TOKEN", value);
        });`
    )
};

const LAYOUT = {
    "templates/Main.jsx": `
        export default ({ content }) => <html><body><main dangerouslySetInnerHTML={{ __html: content }} /></body></html>;
    `
};

const build = async (files: Record<string, string>, config: unknown = {}) => {
    const root = makeSite();
    await writeFiles(root, { ...LAYOUT, ...PLUGINS, ...files });
    const outcome = runNodeScript(root, buildScript(root, config)) as Outcome;
    const main = (file: string) =>
        readFileSync(path.join(root, "build", file), "utf8").match(/<main>([\s\S]*)<\/main>/)?.[1];
    return { outcome, main };
};

const SAMPLE = [
    "## A heading: with punctuation?",
    "",
    "Text with a note.[^1] ~~Struck~~ and ~single~.",
    "",
    "| a | b |",
    "| - | - |",
    "| 1 | 2 |",
    "",
    "Term",
    ": Definition",
    "",
    "```js",
    "const x = 1;",
    "```",
    "",
    "[^1]: The note."
].join("\n");

// The two serializers (rehype-stringify for .md, Preact for .mdx) differ in
// ways that don't change the DOM: whitespace between table tags, and how a
// boolean data attribute is written (`=""` vs `="true"` vs bare).
const serializerNeutral = (html: string) =>
    html.replace(/>\s+</g, "><").replace(/ (data-[a-z-]+)="(?:true)?"/g, " $1");

describe("one Markdown pipeline for .md and .mdx", () => {
    it("renders the same Markdown to the same HTML in both", async () => {
        const { outcome, main } = await build({
            "content/a.md": SAMPLE,
            "content/b.mdx": SAMPLE
        });
        expect(outcome.ok).toBe(true);
        const md = serializerNeutral(main("a/index.html")!);
        expect(md).toBe(serializerNeutral(main("b/index.html")!));
        expect(md).toContain('<h2 id="a-heading-with-punctuation">');
        expect(md).toContain("<del>Struck</del> and <del>single</del>");
        expect(md).toContain('<sup><a href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref');
        expect(md).toContain('<section data-footnotes class="footnotes">');
        expect(md).toContain("<table>");
        expect(md).toContain("<dl>");
        expect(md).toContain('<span class="hljs-keyword">const</span>');
    });

    it("keeps raw HTML in .md and doesn't treat indented text as code", async () => {
        const { outcome, main } = await build({
            "content/page.md": '<div class="note">\n\n*Hi*\n\n</div>\n\n    indented, not code'
        });
        expect(outcome.ok).toBe(true);
        expect(main("page/index.html")).toBe(
            '<div class="note">\n<p><em>Hi</em></p>\n</div>\n<p>indented, not code</p>'
        );
    });
});

describe("site Markdown plugins (markdown config)", () => {
    it("runs package-name plugins, with options, async ones included, in .md and .mdx", async () => {
        const { outcome, main } = await build(
            { "content/a.md": "Hello TOKEN", "content/b.mdx": "Hello TOKEN" },
            {
                markdown: {
                    remarkPlugins: [["remark-token", { value: "world" }]],
                    rehypePlugins: ["rehype-async-note"]
                }
            }
        );
        expect(outcome.ok).toBe(true);
        for (const file of ["a/index.html", "b/index.html"]) {
            expect(main(file)).toBe("<p>Hello world</p><p>async plugin ran</p>");
        }
    });

    it("drops highlighting with highlight: false", async () => {
        const { outcome, main } = await build(
            { "content/a.md": "```js\nconst x = 1;\n```" },
            { markdown: { highlight: false } }
        );
        expect(outcome.ok).toBe(true);
        expect(main("a/index.html")).toBe('<pre><code class="language-js">const x = 1;\n</code></pre>');
    });

    it("fails clearly when a plugin package isn't installed", async () => {
        const { outcome } = await build(
            { "content/a.md": "Hi" },
            { markdown: { remarkPlugins: ["remark-missing"] } }
        );
        expect(outcome.ok).toBe(false);
        expect(outcome.errors!.join("\n")).toMatch(/remark-missing/);
    });
});

describe("markdown() in templates", () => {
    const template = `
        import { markdown } from ${JSON.stringify(INDEX_URL)};
        export default () => <html><body><main dangerouslySetInnerHTML={{ __html: markdown("## Hi TOKEN") }} /></body></html>;
    `;

    it("renders with the site's pipeline during a build", async () => {
        const { outcome, main } = await build(
            { "templates/Main.jsx": template, "content/a.md": "x" },
            { markdown: { remarkPlugins: [["remark-token", { value: "there" }]] } }
        );
        expect(outcome.ok).toBe(true);
        expect(main("a/index.html")).toBe('<h2 id="hi-there">Hi there</h2>');
    });

    it("fails with a clear message when a configured plugin is async", async () => {
        const { outcome } = await build(
            { "templates/Main.jsx": template, "content/a.md": "x" },
            { markdown: { rehypePlugins: ["rehype-async-note"] } }
        );
        expect(outcome.ok).toBe(false);
        expect(outcome.errors!.join("\n")).toMatch(/markdown\(\) is synchronous, but a configured Markdown plugin is async/);
    });
});
