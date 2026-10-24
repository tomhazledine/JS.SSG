import { describe, expect, it } from "vitest";

import { isTransformable, transformSource } from "../../src/loader/transform.ts";

describe("transformSource", () => {
    it("compiles JSX against Preact's automatic runtime", () => {
        const code = transformSource("export default () => <p>hi</p>;", "/site/A.jsx");
        expect(code).toContain('from "preact/jsx-runtime"');
        expect(code).not.toContain("<p>");
    });

    it("compiles TSX, including non-erasable TypeScript", () => {
        const source = `
            enum Size { Small, Large }
            const label = (size: Size): string => Size[size];
            export default () => <p>{label(Size.Large)}</p>;
        `;
        const code = transformSource(source, "/site/B.tsx");
        expect(code).toContain("Size");
        expect(code).not.toContain(": string");
    });

    it("embeds an inline source map pointing at the original file", () => {
        const code = transformSource("export default () => <p/>;", "/site/C.jsx");
        const map = code.match(/sourceMappingURL=data:application\/json;base64,(.+)$/m);
        expect(map).not.toBeNull();
        const decoded = JSON.parse(Buffer.from(map![1]!, "base64").toString());
        expect(decoded.sources).toEqual(["/site/C.jsx"]);
    });

    it("reports syntax errors with the file name", () => {
        expect(() => transformSource("export default () => <p>;", "/site/Broken.jsx")).toThrow(
            /Broken\.jsx/
        );
    });
});

describe("isTransformable", () => {
    it("covers jsx, tsx, and ts but not plain js", () => {
        expect(isTransformable("A.jsx")).toBe(true);
        expect(isTransformable("A.tsx")).toBe(true);
        expect(isTransformable("a.ts")).toBe(true);
        expect(isTransformable("a.js")).toBe(false);
        expect(isTransformable("a.mdx")).toBe(false);
    });
});
