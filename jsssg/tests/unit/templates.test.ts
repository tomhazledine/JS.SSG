import path from "node:path";
import { describe, expect, it } from "vitest";

import { findTemplateFiles } from "../../src/render/templates.ts";
import { makeSite, writeFiles } from "../support/node-script.ts";

describe("findTemplateFiles", () => {
    it("keys .jsx/.tsx files by basename at any depth, skipping _ files and folders", async () => {
        const root = makeSite();
        await writeFiles(root, {
            "Main.jsx": "",
            "layouts/Article.tsx": "",
            "components/Icon.jsx": "",
            "components/_helpers.tsx": "",
            "_utils/Thing.jsx": "",
            "utils.js": "",
            "data.ts": ""
        });
        const files = await findTemplateFiles(root);
        expect(Object.fromEntries(files)).toEqual({
            Article: path.join(root, "layouts/Article.tsx"),
            Icon: path.join(root, "components/Icon.jsx"),
            Main: path.join(root, "Main.jsx")
        });
    });

    it("fails on duplicate names, listing every path", async () => {
        const root = makeSite();
        await writeFiles(root, { "layouts/Card.jsx": "", "components/Card.tsx": "" });
        await expect(findTemplateFiles(root)).rejects.toThrow(
            /Card: components\/Card\.tsx, layouts\/Card\.jsx/
        );
    });

    it("returns no templates for a missing directory", async () => {
        expect((await findTemplateFiles("/definitely/not/here")).size).toBe(0);
    });
});
