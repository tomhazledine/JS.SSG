import { describe, expect, it } from "vitest";

import { findStyleEntries, styleOutputPath } from "../../src/assets/styles.ts";
import { makeSite, writeFiles } from "../support/node-script.ts";

describe("findStyleEntries", () => {
    it("finds css/scss/sass entries, skipping _ files and _ folders", async () => {
        const root = makeSite();
        await writeFiles(root, {
            "app.scss": "",
            "print.css": "",
            "legacy.sass": "",
            "_vars.scss": "",
            "_partials/buttons.css": "",
            "themes/dark.css": "",
            "notes.md": ""
        });
        expect(await findStyleEntries(root)).toEqual(["app.scss", "legacy.sass", "print.css", "themes/dark.css"]);
    });
});

describe("styleOutputPath", () => {
    it("names output {appName.}name.css, keeping subfolders", () => {
        expect(styleOutputPath("app.scss", false)).toBe("app.css");
        expect(styleOutputPath("app.scss", "mysite")).toBe("mysite.app.css");
        expect(styleOutputPath("themes/dark.css", "mysite")).toBe("themes/mysite.dark.css");
    });
});
