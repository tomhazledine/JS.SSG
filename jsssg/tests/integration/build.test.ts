import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { XMLValidator } from "fast-xml-parser";
import { describe, expect, it } from "vitest";

import { buildScript } from "../support/build-script.ts";
import { makeSite, runNodeScript, writeFiles } from "../support/node-script.ts";

type Outcome =
    | { ok: true; result: { pages: number; copied: number; warnings: string[] } }
    | { ok: false; errors: string[] };

const SITE = {
    "content/index.md": "---\ntitle: Home\nlayout: Home\nexcludeFromCollections: true\n---\n\nWelcome",
    "content/posts/first.md": "---\ntitle: First\nlayout: Article\ndate: 2022-10-01\n---\n\n# Hello\n\nText",
    "content/posts/bare.md": "---\ntitle: Bare\ndate: 2022-10-02\npermalink: /bare/\n---\n\nNo layout",
    "content/posts/my-drafts-post.md": "---\ntitle: Not a draft\n---\n\nIncluded",
    "content/drafts/secret.md": "---\ntitle: Secret\n---\n\nDraft",
    "content/images/pic.png": "not really a png",
    "templates/layouts/Main.jsx": `
        import Shell from "../components/Shell.jsx";
        export default ({ content, page }) => (
            <Shell title={page.title}><div dangerouslySetInnerHTML={{ __html: content }} /></Shell>
        );
    `,
    "templates/layouts/Article.tsx": `
        import Shell from "../components/Shell.jsx";
        import { label } from "../_lib/label.ts";
        import type { PageProps } from "jsssg";
        export default ({ content, page }: PageProps) => (
            <Shell title={label(page.title ?? "")}><article dangerouslySetInnerHTML={{ __html: content }} /></Shell>
        );
    `,
    "templates/layouts/Home.jsx": `
        export default ({ site }) => (
            <html><body><ul>{site.posts.map(post => <li>{post.url}</li>)}</ul></body></html>
        );
    `,
    "templates/components/Shell.jsx": `
        export default ({ title, children }) => <html><head><title>{title}</title></head><body>{children}</body></html>;
    `,
    "templates/_lib/label.ts": "export const label = (title: string): string => `Article: ${title}`;"
};

const build = async (files: Record<string, string>, config: unknown = {}) => {
    const root = makeSite();
    await writeFiles(root, files);
    const outcome = runNodeScript(root, buildScript(root, config)) as Outcome;
    const read = (file: string) => readFileSync(path.join(root, "build", file), "utf8");
    const exists = (file: string) => existsSync(path.join(root, "build", file));
    return { outcome, read, exists };
};

describe("build", () => {
    it("renders markdown pages through layouts and copies assets", async () => {
        const { outcome, read, exists } = await build(SITE);
        expect(outcome).toEqual({ ok: true, result: expect.objectContaining({ pages: 4, copied: 1, warnings: [] }) });

        expect(read("posts/first/index.html")).toBe(
            '<!DOCTYPE html><html><head><title>Article: First</title></head><body><article><h1 id="hello">Hello</h1>\n<p>Text</p></article></body></html>'
        );
        expect(read("bare/index.html")).toContain("<title>Bare</title>");
        expect(read("index.html")).toBe(
            "<!DOCTYPE html><html><body><ul><li>/bare/</li><li>/posts/first/</li><li>/posts/my-drafts-post/</li></ul></body></html>"
        );
        expect(read("images/pic.png")).toBe("not really a png");
        expect(exists("drafts/secret/index.html")).toBe(false);
    });

    it("falls back to the built-in default when there's no Main template", async () => {
        const { outcome, read } = await build({
            "content/page.md": "---\ntitle: Page\n---\n\nBody"
        });
        expect(outcome.ok).toBe(true);
        expect(read("page/index.html")).toBe(
            '<!DOCTYPE html><html lang="en"><body><h1>The default fallback template</h1><p>Body</p></body></html>'
        );
    });

    it("warns when a page names a layout that doesn't exist", async () => {
        const { outcome, read } = await build({
            ...SITE,
            "content/typo.md": "---\ntitle: Typo\nlayout: Articel\n---\n\nBody"
        });
        expect(outcome.ok && outcome.result.warnings).toEqual([
            expect.stringMatching(/typo\.md: layout "Articel" not found/)
        ]);
        expect(read("typo/index.html")).toContain("<title>Typo</title>");
    });

    it("fails on invalid frontmatter, reporting every bad file and writing nothing", async () => {
        const { outcome, exists } = await build({
            ...SITE,
            "content/bad-one.md": "---\ntitle: [unclosed\n---\n",
            "content/bad-two.md": "---\n- a list\n---\n"
        });
        expect(outcome.ok).toBe(false);
        expect(!outcome.ok && outcome.errors).toEqual([
            "Build failed: 2 error(s) while reading content",
            expect.stringMatching(/Invalid frontmatter in .*bad-one\.md/),
            expect.stringMatching(/Invalid frontmatter in .*bad-two\.md/)
        ]);
        expect(exists("index.html")).toBe(false);
    });

    it("fails when a template doesn't default-export a component", async () => {
        const { outcome } = await build({
            ...SITE,
            "templates/components/helpers.jsx": "export const helper = () => <p/>;"
        });
        expect(!outcome.ok && outcome.errors.join("\n")).toMatch(
            /helpers\.jsx: a template must default-export a component.*prefix its name/
        );
    });

    it("fails on duplicate template names", async () => {
        const { outcome } = await build({ ...SITE, "templates/Shell.tsx": "export default () => null;" });
        expect(!outcome.ok && outcome.errors.join("\n")).toMatch(/Duplicate template names:\n {2}Shell:/);
    });

    it("reports every page whose template throws, naming the page", async () => {
        const { outcome, exists } = await build({
            ...SITE,
            "templates/layouts/Article.tsx": "export default () => { throw new Error('boom'); };",
            "content/posts/second.md": "---\ntitle: Second\nlayout: Article\n---\n\nText"
        });
        expect(!outcome.ok && outcome.errors).toEqual([
            "Build failed: 2 error(s) while rendering pages",
            expect.stringMatching(/first\.md: boom$/),
            expect.stringMatching(/second\.md: boom$/)
        ]);
        expect(exists("bare/index.html")).toBe(false);
    });

    it("resolves content, templates, and output dirs from config", async () => {
        const root = makeSite();
        await writeFiles(root, {
            "src/pages/a.md": "---\ntitle: A\n---\n\nA",
            "src/pages/wip/b.md": "---\ntitle: B\n---\n\nB",
            "src/layouts/Main.jsx": "export default ({ page }) => <p>{page.title}</p>;"
        });
        const config = { in: "src/pages", templates: "src/layouts", out: "dist", ignore: "wip" };
        const outcome = runNodeScript(root, buildScript(root, config)) as Outcome;
        expect(outcome.ok && outcome.result.pages).toBe(1);
        expect(readFileSync(path.join(root, "dist/a/index.html"), "utf8")).toBe("<!DOCTYPE html><p>A</p>");
    });

    it("writes a feed, sitemap and search index from each page's body", async () => {
        const { outcome, read } = await build(
            {
                ...SITE,
                "content/posts/first.md":
                    "---\ntitle: First\ndate: 2022-10-01\nlayout: Main\n---\n\n# Hello\n\n![pic](/images/pic.png)\n\n[Home](/)",
                "templates/layouts/Main.jsx": `
                    export default ({ content }) => (
                        <html><body><nav>Site nav</nav><main dangerouslySetInnerHTML={{ __html: content }} /></body></html>
                    );
                `
            },
            { data: { url: "https://site.com", title: "Site" } }
        );
        expect(outcome.ok).toBe(true);

        const feed = read("feed.xml");
        expect(XMLValidator.validate(feed)).toBe(true);
        expect([...feed.matchAll(/<entry><title>([^<]*)/g)].map(m => m[1])).toEqual(["Bare", "First"]);
        // The page body only, not the layout around it, with absolute URLs.
        expect(feed).not.toContain("Site nav");
        expect(feed).toContain("src=&quot;https://site.com/images/pic.png&quot;");
        expect(feed).toContain("href=&quot;https://site.com/&quot;");

        const sitemap = read("sitemap.xml");
        expect(XMLValidator.validate(sitemap)).toBe(true);
        expect([...sitemap.matchAll(/<loc>([^<]*)/g)].map(m => m[1])).toEqual([
            "https://site.com/",
            "https://site.com/bare/",
            "https://site.com/posts/first/",
            "https://site.com/posts/my-drafts-post/"
        ]);

        const search = JSON.parse(read("search-data.json"));
        expect(search.find((entry: { url: string }) => entry.url === "/posts/first/")).toEqual({
            title: "First",
            url: "/posts/first/",
            content: ["Hello", "Home"]
        });
    });

    it("skips each output when its config flag is false", async () => {
        const { outcome, exists } = await build(SITE, { rss: false, sitemap: false, search: false });
        expect(outcome.ok).toBe(true);
        for (const file of ["feed.xml", "sitemap.xml", "search-data.json"]) expect(exists(file)).toBe(false);
    });
});
