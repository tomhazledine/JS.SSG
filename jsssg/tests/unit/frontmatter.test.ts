import { describe, expect, it } from "vitest";

import { parseFrontmatter } from "../../src/content/frontmatter.ts";

describe("parseFrontmatter", () => {
    it("splits YAML from the body", () => {
        expect(parseFrontmatter("---\ntitle: Hi\ndate: 2022-10-01\n---\n\nBody", "a.md")).toEqual({
            frontmatter: { title: "Hi", date: "2022-10-01" },
            body: "\nBody"
        });
    });

    it("keeps dates as strings", () => {
        const { frontmatter } = parseFrontmatter("---\ndate: 2022-10-01\n---\n", "a.md");
        expect(frontmatter.date).toBe("2022-10-01");
    });

    it("leaves later --- rules in the body", () => {
        const { body } = parseFrontmatter("---\ntitle: Hi\n---\nOne\n---\nTwo", "a.md");
        expect(body).toBe("One\n---\nTwo");
    });

    it("treats a file without an opening --- as all body", () => {
        const source = "# Title\n\ntext\n---\nmore";
        expect(parseFrontmatter(source, "a.md")).toEqual({ frontmatter: {}, body: source });
    });

    it("accepts an empty block", () => {
        expect(parseFrontmatter("---\n---\nBody", "a.md")).toEqual({ frontmatter: {}, body: "Body" });
        expect(parseFrontmatter("---\n\n---\nBody", "a.md")).toEqual({ frontmatter: {}, body: "Body" });
    });

    it("handles CRLF line endings", () => {
        expect(parseFrontmatter("---\r\ntitle: Hi\r\n---\r\nBody", "a.md")).toEqual({
            frontmatter: { title: "Hi" },
            body: "Body"
        });
    });

    it("fails on invalid YAML, naming the file", () => {
        expect(() => parseFrontmatter("---\ntitle: [unclosed\n---\n", "posts/bad.md")).toThrow(
            /Invalid frontmatter in posts\/bad\.md/
        );
    });

    it("fails when the block never closes", () => {
        expect(() => parseFrontmatter("---\ntitle: Hi\nBody", "a.md")).toThrow(/no closing/);
    });

    it("fails when the YAML isn't key/value pairs", () => {
        expect(() => parseFrontmatter("---\n- a\n- b\n---\n", "a.md")).toThrow(/got a list/);
        expect(() => parseFrontmatter("---\njust text\n---\n", "a.md")).toThrow(/got string/);
    });
});
