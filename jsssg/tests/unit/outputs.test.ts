import { XMLValidator } from "fast-xml-parser";
import { describe, expect, it } from "vitest";

import { buildFeed } from "../../src/outputs/feed.ts";
import { feedHtml, parseFragment } from "../../src/outputs/html.ts";
import { buildSearchIndex, searchContent, wrapWords } from "../../src/outputs/search.ts";
import { buildSitemap } from "../../src/outputs/sitemap.ts";
import { pageDate } from "../../src/outputs/xml.ts";
import type { Frontmatter, Page } from "../../src/types.ts";

const page = (url: string, frontmatter: Frontmatter = {}, markdown = "Body"): Page => ({
    type: "markdown",
    frontmatter,
    markdown,
    url,
    filePath: `/out${url}index.html`,
    sourcePath: `/content${url}.md`
});

const valid = (xml: string) => expect(XMLValidator.validate(xml)).toBe(true);

describe("pageDate", () => {
    it("accepts YYYY-MM-DD strings and Dates, and nothing else", () => {
        expect(pageDate("2022-03-04")).toBe("2022-03-04");
        expect(pageDate(new Date("2022-03-04T00:00:00Z"))).toBe("2022-03-04");
        for (const bad of [undefined, "", "2022-3-4", "2022-13-45", "soon", 20220304]) {
            expect(pageDate(bad)).toBeNull();
        }
    });
});

describe("sitemap", () => {
    const pages = [
        page("/", { excludeFromCollections: true }),
        page("/post/", { date: "2022-03-04" }),
        page("/404.html", { excludeFromCollections: true }),
        page("/thanks/", { sitemap: false })
    ];

    it("lists every page except the 404 page and sitemap: false, with lastmod only when dated", () => {
        const xml = buildSitemap(pages, "https://site.com/");
        valid(xml);
        expect(xml).toBe(
            '<?xml version="1.0" encoding="UTF-8"?>\n' +
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
                "<url><loc>https://site.com/</loc></url>" +
                "<url><loc>https://site.com/post/</loc><lastmod>2022-03-04</lastmod></url>" +
                "</urlset>\n"
        );
    });

    it("never doubles slashes, whether or not data.url ends in one", () => {
        for (const url of ["https://site.com", "https://site.com/"]) {
            expect(buildSitemap([page("/post/")], url)).toContain("<loc>https://site.com/post/</loc>");
        }
    });
});

describe("feed", () => {
    const tree = (html: string) => parseFragment(html);

    it("makes root-relative href and src absolute and strips SVG", () => {
        const html = feedHtml(
            tree('<p><a href="/a/">a</a> <a href="//cdn.com/x">b</a> <a href="#top">c</a><img src="/i.png" alt=""><svg><path d="M0"/></svg></p>'),
            "https://site.com/"
        );
        expect(html).toBe(
            '<p><a href="https://site.com/a/">a</a> <a href="//cdn.com/x">b</a> <a href="#top">c</a><img src="https://site.com/i.png" alt=""></p>'
        );
    });

    const posts = [
        { page: page("/old/", { title: "Old", date: "2021-01-01" }), tree: tree("<p>Old</p>") },
        { page: page("/new/", { title: "New & <shiny>", date: "2022-01-01" }), tree: tree("<p>New</p>") },
        { page: page("/undated/", { title: "Undated" }), tree: tree("<p>x</p>") },
        { page: page("/empty/", { title: "Empty", date: "2023-01-01" }, "  \n"), tree: tree("") }
    ];

    it("lists dated, non-empty posts newest first, as valid Atom", () => {
        const xml = buildFeed({
            posts,
            data: { url: "https://site.com", title: "Site", summary: "About", author: "Me", authorEmail: "me@site.com" },
            version: "2.0.0"
        });
        valid(xml);
        expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">')).toBe(true);
        expect(xml).toContain("<subtitle>About</subtitle>");
        expect(xml).toContain("<author><name>Me</name><email>me@site.com</email></author>");
        expect(xml).toContain('<link href="https://site.com/feed.xml" rel="self"/>');
        expect(xml).toContain("<updated>2022-01-01T00:00:00Z</updated><id>https://site.com/</id>");
        expect([...xml.matchAll(/<entry><title>([^<]*)<\/title>/g)].map(m => m[1])).toEqual([
            "New &amp; &lt;shiny&gt;",
            "Old"
        ]);
        expect(xml).toContain('<content type="html">&lt;p&gt;New&lt;/p&gt;</content>');
    });

    it("leaves out subtitle and author when they aren't set", () => {
        const xml = buildFeed({ posts, data: { url: "https://site.com/", title: "Site" }, version: "2.0.0" });
        valid(xml);
        expect(xml).not.toContain("<subtitle");
        expect(xml).not.toContain("<author");
    });
});

describe("search", () => {
    it("wraps text into lines of at most 240 characters at word boundaries", () => {
        const words = Array.from({ length: 100 }, (_, i) => `word${i}`).join(" ");
        const lines = wrapWords(words);
        expect(lines.length).toBeGreaterThan(1);
        expect(lines.every(line => line.length <= 240)).toBe(true);
        expect(lines.join(" ")).toBe(words);
        expect(wrapWords("x".repeat(300))).toEqual(["x".repeat(300)]);
    });

    it("splits sentences and keeps words apart across block elements", () => {
        const content = searchContent(
            parseFragment("<h2>Basic command</h2><pre><code>yarn jsssg</code></pre><p>One. Two &amp; three.</p><ul><li>a</li><li>b</li></ul>")
        );
        expect(content).toEqual(["Basic command", "yarn jsssg", "One.", "Two & three.", "a", "b"]);
    });

    it("keeps v1's shape: chosen frontmatter fields, url and content, skipping hideFromSearch", () => {
        const index = buildSearchIndex(
            [
                { page: page("/a/", { title: "A", tags: ["x"] }), tree: parseFragment("<p>Hi.</p>") },
                { page: page("/b/", { title: "B", hideFromSearch: true }), tree: parseFragment("<p>No.</p>") }
            ],
            ["title"]
        );
        expect(index).toEqual([{ title: "A", url: "/a/", content: ["Hi."] }]);
    });
});
