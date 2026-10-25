import { describe, expect, it } from "vitest";

import { convertHtmlComments } from "../../src/loader/mdx.ts";

describe("convertHtmlComments", () => {
    it("rewrites single-line comments as MDX comments", () => {
        expect(convertHtmlComments("Text <!-- note --> more\n")).toBe("Text {/* note */} more\n");
    });

    it("rewrites comments spanning several lines", () => {
        expect(convertHtmlComments("<!-- one\ntwo\nthree -->\nAfter\n")).toBe(
            "{/* one\ntwo\nthree */}\nAfter\n"
        );
    });

    it("escapes */ inside a comment so it can't close the MDX comment early", () => {
        expect(convertHtmlComments("<!-- a */ b -->")).toBe("{/* a *\\/ b */}");
    });

    it("leaves fenced code blocks alone", () => {
        const source = "```html\n<!-- kept -->\n```\n~~~\n<!-- kept -->\n~~~\n<!-- gone -->\n";
        expect(convertHtmlComments(source)).toBe(
            "```html\n<!-- kept -->\n```\n~~~\n<!-- kept -->\n~~~\n{/* gone */}\n"
        );
    });

    it("only closes a fence with a matching marker at least as long", () => {
        const source = "````\n```\n<!-- kept -->\n````\n<!-- gone -->";
        expect(convertHtmlComments(source)).toBe("````\n```\n<!-- kept -->\n````\n{/* gone */}");
    });

    it("leaves inline code alone", () => {
        expect(convertHtmlComments("Use `<!-- x -->` or ``<!-- y -->`` <!-- z -->")).toBe(
            "Use `<!-- x -->` or ``<!-- y -->`` {/* z */}"
        );
    });

    it("leaves source without comments untouched", () => {
        const source = "# Title\n\n<Callout title={page.title}>Hi</Callout>\n";
        expect(convertHtmlComments(source)).toBe(source);
    });
});
