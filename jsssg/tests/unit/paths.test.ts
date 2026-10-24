import { describe, expect, it } from "vitest";

import { buildPagePaths } from "../../src/content/paths.ts";

describe("buildPagePaths", () => {
    it.each([
        ["posts/foo.md", "/posts/foo/", "posts/foo/index.html"],
        ["foo.mdx", "/foo/", "foo/index.html"],
        ["index.md", "/", "index.html"],
        ["posts/index.md", "/posts/", "posts/index.html"],
        ["index/bar.md", "/index/bar/", "index/bar/index.html"]
    ])("derives %s → %s", (source, url, outputPath) => {
        expect(buildPagePaths(source)).toEqual({ url, outputPath });
    });

    it.each([
        ["first-post", "/first-post/", "first-post/index.html"],
        ["/first-post", "/first-post/", "first-post/index.html"],
        ["/first-post/", "/first-post/", "first-post/index.html"],
        ["/nested/path/", "/nested/path/", "nested/path/index.html"],
        ["404.html", "/404.html", "404.html"],
        ["/404.html", "/404.html", "404.html"],
        ["feed.xml", "/feed.xml", "feed.xml"],
        ["/blog/index", "/blog/", "blog/index.html"],
        ["/blog/index.html", "/blog/", "blog/index.html"]
    ])("honours permalink %s", (permalink, url, outputPath) => {
        expect(buildPagePaths("posts/anything.md", permalink)).toEqual({ url, outputPath });
    });

    it("treats an empty permalink as absent", () => {
        expect(buildPagePaths("posts/foo.md", "")).toEqual(buildPagePaths("posts/foo.md"));
    });

    it("stringifies non-string permalinks", () => {
        expect(buildPagePaths("a.md", 404).url).toBe("/404/");
    });

    it("refuses permalinks that escape the output directory", () => {
        expect(() => buildPagePaths("a.md", "../outside.html")).toThrow(/outside the output/);
    });
});
