import { readdirSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import {
    LOADER_URL,
    PREACT_URL,
    makeSite,
    runNodeScript,
    writeFiles
} from "../support/node-script.ts";

const listTree = (root: string) => readdirSync(root, { recursive: true }).sort();

let root: string;

beforeEach(async () => {
    root = makeSite();
    await writeFiles(root, {
        "node_modules/fake-pkg/package.json": JSON.stringify({
            name: "fake-pkg",
            type: "module",
            exports: "./index.js"
        }),
        "node_modules/fake-pkg/index.js": `
            globalThis.fakePkgLoads = (globalThis.fakePkgLoads ?? 0) + 1;
            export const shout = text => text.toUpperCase();
        `,
        "templates/Main.jsx": `
            export default ({ children }) => <main data-version="1">{children}</main>;
        `,
        "templates/_helpers/format.ts": `
            export const format = (title: string): string => \`[\${title}]\`;
        `,
        "templates/Article.jsx": `
            import * as preact from "preact";
            import { shout } from "fake-pkg";
            import Main from "./Main.jsx";
            import { format } from "./_helpers/format.ts";

            export const preactInstance = preact;
            export default ({ page }) => (
                <Main><h1>{shout(format(page.title))}</h1></Main>
            );
        `,
        "templates/Broken.tsx": `
            const fail = (): never => {
                throw new Error("template failed");
            };
            export default () => <p>{fail()}</p>;
        `
    });
});

describe("loader", () => {
    it("imports a JSX template with sibling, helper, and npm imports, writing no files", () => {
        const before = listTree(root);
        const result = runNodeScript(
            root,
            `
            const { importSiteModule } = await import(${JSON.stringify(LOADER_URL)});
            const { preact, renderToString } = await import(${JSON.stringify(PREACT_URL)});
            const Article = await importSiteModule(${JSON.stringify(`${root}/templates/Article.jsx`)}, 1);
            const html = renderToString(preact.h(Article.default, { page: { title: "hello" } }));
            console.log(JSON.stringify({
                html,
                sharedPreact: Article.preactInstance.options === preact.options
            }));
            `
        );
        expect(result).toEqual({
            html: '<main data-version="1"><h1>[HELLO]</h1></main>',
            sharedPreact: true
        });
        const after = listTree(root).filter(file => !String(file).startsWith("script-"));
        expect(after).toEqual(before);
    });

    it("re-evaluates the whole site import graph for a new generation", () => {
        const result = runNodeScript(
            root,
            `
            import { writeFileSync } from "node:fs";
            const { importSiteModule } = await import(${JSON.stringify(LOADER_URL)});
            const { preact, renderToString } = await import(${JSON.stringify(PREACT_URL)});
            const render = mod => renderToString(preact.h(mod.default, { page: { title: "x" } }));
            const articlePath = ${JSON.stringify(`${root}/templates/Article.jsx`)};

            const first = await importSiteModule(articlePath, 1);
            writeFileSync(${JSON.stringify(`${root}/templates/Main.jsx`)},
                'export default ({ children }) => <main data-version="2">{children}</main>;');
            const sameGeneration = await importSiteModule(articlePath, 1);
            const second = await importSiteModule(articlePath, 2);

            console.log(JSON.stringify({
                first: render(first),
                sameGeneration: render(sameGeneration),
                second: render(second),
                fakePkgLoads: globalThis.fakePkgLoads
            }));
            `
        );
        expect(result).toEqual({
            first: '<main data-version="1"><h1>[X]</h1></main>',
            sameGeneration: '<main data-version="1"><h1>[X]</h1></main>',
            second: '<main data-version="2"><h1>[X]</h1></main>',
            fakePkgLoads: 1
        });
    });

    it("maps runtime errors back to the original template source", () => {
        const result = runNodeScript(
            root,
            `
            const { importSiteModule } = await import(${JSON.stringify(LOADER_URL)});
            const { preact, renderToString } = await import(${JSON.stringify(PREACT_URL)});
            const Broken = await importSiteModule(${JSON.stringify(`${root}/templates/Broken.tsx`)}, 1);
            try {
                renderToString(preact.h(Broken.default));
            } catch (error) {
                const frame = error.stack.split("\\n").find(line => line.includes("Broken.tsx"));
                console.log(JSON.stringify({ message: error.message, frame }));
            }
            `
        ) as { message: string; frame: string };
        expect(result.message).toBe("template failed");
        expect(result.frame).toMatch(/Broken\.tsx:3:\d+/);
    });
});
