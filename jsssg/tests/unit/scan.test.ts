import { describe, expect, it } from "vitest";

import { listFiles } from "../../src/content/scan.ts";
import { makeSite, writeFiles } from "../support/node-script.ts";

describe("listFiles", () => {
    it("lists files recursively, skipping extensionless files", async () => {
        const root = makeSite();
        await writeFiles(root, { "a.md": "", "posts/b.md": "", ".DS_Store": "", "LICENSE": "" });
        expect(await listFiles(root)).toEqual(["a.md", "posts/b.md"]);
    });

    it("ignores a directory by whole path segments", async () => {
        const root = makeSite();
        await writeFiles(root, {
            "drafts/a.md": "",
            "drafts/nested/b.md": "",
            "my-drafts-post.md": "",
            "drafts-old/c.md": "",
            "posts/drafts/d.md": ""
        });
        expect(await listFiles(root, "drafts")).toEqual([
            "drafts-old/c.md",
            "my-drafts-post.md",
            "posts/drafts/d.md"
        ]);
        expect(await listFiles(root, "posts/drafts/")).toEqual([
            "drafts-old/c.md",
            "drafts/a.md",
            "drafts/nested/b.md",
            "my-drafts-post.md"
        ]);
    });

    it("returns nothing for a missing directory", async () => {
        expect(await listFiles("/definitely/not/here")).toEqual([]);
    });
});
