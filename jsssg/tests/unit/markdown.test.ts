import { describe, expect, it } from "vitest";

import { activatePipeline, createPipeline, markdown } from "../../src/render/markdown.ts";

describe("markdown()", () => {
    it("uses the default pipeline outside a build", () => {
        expect(markdown("# Hi\n\n~~old~~ `code`")).toBe('<h1 id="hi">Hi</h1>\n<p><del>old</del> <code>code</code></p>');
    });

    it("uses the active pipeline, and restores the previous one", async () => {
        const shout = () => (tree: { children: { children?: { value?: string }[] }[] }) => {
            for (const text of tree.children[0]!.children ?? []) text.value = text.value?.toUpperCase();
        };
        const restore = activatePipeline(await createPipeline({ remarkPlugins: [shout] }));
        expect(markdown("hello")).toBe("<p>HELLO</p>");
        restore();
        expect(markdown("hello")).toBe("<p>hello</p>");
    });
});
