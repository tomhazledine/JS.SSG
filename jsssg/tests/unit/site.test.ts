import { describe, expect, it } from "vitest";

import { resolveConfig } from "../../src/config.ts";
import { buildSite, byDateDescending, paginator } from "../../src/site.ts";
import type { Frontmatter, Page } from "../../src/types.ts";

const page = (url: string, frontmatter: Frontmatter = {}): Page => ({
    type: "markdown",
    frontmatter,
    markdown: "",
    url,
    filePath: `/out${url}index.html`,
    sourcePath: `/content${url}.md`
});

const urls = (pages: Page[]) => pages.map(p => p.url);

describe("buildSite", () => {
    const pages = [
        page("/about/", { excludeFromCollections: true, tags: ["meta"] }),
        page("/old/", { date: "2020-01-01", tags: "dev", categories: ["notes"] }),
        page("/new/", { date: "2022-06-01", tags: ["dev", "audio"] }),
        page("/undated/", { tags: ["dev"] }),
        page("/mid/", { date: "2021-03-15", tags: ["audio"] })
    ];
    const site = buildSite(resolveConfig({ data: { title: "Site" } }), pages);

    it("spreads config.data and splits standalone pages from posts", () => {
        expect(site.title).toBe("Site");
        expect(site.url).toBe("http://localhost:8080/");
        expect(urls(site.allPages)).toEqual(["/about/", "/old/", "/new/", "/undated/", "/mid/"]);
        expect(urls(site.pages)).toEqual(["/about/"]);
        expect(urls(site.posts)).toEqual(["/old/", "/new/", "/undated/", "/mid/"]);
    });

    it("collects every value per key in first-seen order, ignoring standalone pages (SPEC §2.3.13)", () => {
        expect(site.collections.keys).toEqual({ categories: ["notes"], tags: ["dev", "audio"] });
    });

    it("groups posts per value newest first, dateless last, standalone pages excluded", () => {
        expect(urls(site.collections.pages.tags!.dev!)).toEqual(["/new/", "/old/", "/undated/"]);
        expect(urls(site.collections.pages.tags!.audio!)).toEqual(["/new/", "/mid/"]);
        expect(site.collections.pages.tags!.meta).toBeUndefined();
        expect(urls(site.collections.pages.categories!.notes!)).toEqual(["/old/"]);
    });

    it("uses the configured collection keys", () => {
        const custom = buildSite(resolveConfig({ collections: ["series"] }), [
            page("/a/", { series: "intro", tags: ["ignored"] })
        ]);
        expect(custom.collections.keys).toEqual({ series: ["intro"] });
    });
});

describe("byDateDescending", () => {
    it("keeps file order for equal and missing dates", () => {
        const sorted = [
            page("/x/"),
            page("/a/", { date: "2021-01-01" }),
            page("/y/", { date: "not a date" }),
            page("/b/", { date: "2021-01-01" }),
            page("/c/", { date: "2023-01-01" })
        ].sort(byDateDescending);
        expect(urls(sorted)).toEqual(["/c/", "/a/", "/b/", "/x/", "/y/"]);
    });
});

describe("paginator", () => {
    const pages = [
        page("/about/", { excludeFromCollections: true, date: "2023-01-01" }),
        page("/one/", { date: "2021-01-01", tags: ["articles"] }),
        page("/two/", { date: "2022-01-01", tags: ["articles", "audio"] }),
        page("/three/", { date: "2023-01-01", tags: "articles" }),
        page("/draftish/", { tags: ["articles"] })
    ];
    const site = buildSite(resolveConfig({}), pages);
    const paginate = paginator(site);
    const linkUrls = (links: unknown) => {
        const { next, prev } = links as { next: Page | false; prev: Page | false };
        return { next: next && next.url, prev: prev && prev.url };
    };

    it("returns false for pages without a date", () => {
        expect(paginate(pages[4]!)).toBe(false);
    });

    it("steps through dated posts in `all` (next = newer, prev = older)", () => {
        const pagination = paginate(pages[2]!);
        expect(pagination && linkUrls(pagination.all)).toEqual({ next: "/three/", prev: "/one/" });
        const newest = paginate(pages[3]!);
        expect(newest && linkUrls(newest.all)).toEqual({ next: false, prev: "/two/" });
    });

    it("excludes standalone pages from `all`", () => {
        const pagination = paginate(pages[1]!);
        expect(pagination && linkUrls(pagination.all)).toEqual({ next: "/two/", prev: false });
    });

    it("paginates each collection value the page belongs to", () => {
        const pagination = paginate(pages[2]!) as Record<string, Record<string, unknown>>;
        expect(Object.keys(pagination)).toEqual(["all", "tags"]);
        expect(linkUrls(pagination.tags!.articles)).toEqual({ next: "/three/", prev: "/one/" });
        expect(linkUrls(pagination.tags!.audio)).toEqual({ next: false, prev: false });
    });

    it("gives a page outside a sequence no links", () => {
        const pagination = paginate(pages[0]!);
        expect(pagination && linkUrls(pagination.all)).toEqual({ next: false, prev: false });
    });
});
