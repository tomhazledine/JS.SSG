import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeSite, writeFiles } from "../support/node-script.ts";

const CLI = path.resolve(import.meta.dirname, "../../dist/cli.js");

// Long enough for stray duplicate watch events to have caused a second build.
const SETTLE_MS = 500;

const SITE = {
    "jsssg.config.js": "export default { styles: 'styles', rss: false, sitemap: false, search: false };",
    "content/index.md": "---\ntitle: Home\nexcludeFromCollections: true\n---\n\nVersion one",
    "templates/Main.jsx": `
        import Footer from "./_Footer.jsx";
        export default ({ content }) => (
            <html><body><main dangerouslySetInnerHTML={{ __html: content }} /><Footer /></body></html>
        );
    `,
    "templates/_Footer.jsx": "export default () => <footer>footer one</footer>;",
    "styles/app.css": "body { color: red; }",
    "public/robots.txt": "robots one"
};

type Dev = {
    child: ChildProcess;
    lines: string[];
    errors: string[];
    builds: () => number;
    waitFor: (check: () => boolean, label: string, timeout?: number) => Promise<void>;
    get: (url: string) => Promise<string>;
};

const startDev = async (root: string): Promise<Dev> => {
    const child = spawn(process.execPath, [CLI, "--serve", "--watch", "--port=0"], { cwd: root });
    const lines: string[] = [];
    const errors: string[] = [];
    const collect = (into: string[]) => (chunk: Buffer) =>
        into.push(...chunk.toString().split("\n").filter(Boolean));
    child.stdout.on("data", collect(lines));
    child.stderr.on("data", collect(errors));

    const waitFor = async (check: () => boolean, label: string, timeout = 10_000) => {
        const deadline = Date.now() + timeout;
        while (!check()) {
            if (child.exitCode !== null) throw new Error(`dev process exited: ${errors.join("\n")}`);
            if (Date.now() > deadline) {
                throw new Error(`timed out waiting for ${label}\n${lines.join("\n")}\n${errors.join("\n")}`);
            }
            await sleep(20);
        }
    };

    await waitFor(() => lines.some(line => line.startsWith("Watching for changes")), "watcher");
    const serving = lines.find(line => line.startsWith("Serving"))!;
    const base = serving.slice(serving.lastIndexOf(" at ") + 4);
    // Let any events from writing the fixture flush before counting builds.
    await sleep(SETTLE_MS);

    return {
        child,
        lines,
        errors,
        builds: () => lines.filter(line => line.startsWith("Site generated")).length,
        waitFor,
        get: async url => (await fetch(new URL(url, base))).text()
    };
};

describe("dev loop (--serve --watch)", () => {
    let root: string;
    let dev: Dev;

    beforeAll(async () => {
        root = makeSite();
        await writeFiles(root, SITE);
        dev = await startDev(root);
    }, 20_000);

    afterAll(() => {
        dev?.child.kill();
    });

    const edit = async (file: string, contents: string) => {
        const before = dev.builds();
        writeFileSync(path.join(root, file), contents);
        await dev.waitFor(() => dev.builds() > before, `a rebuild after editing ${file}`);
        await sleep(SETTLE_MS);
        expect(dev.builds(), `rebuilds after editing ${file}`).toBe(before + 1);
    };

    it("serves the initial build", async () => {
        expect(dev.builds()).toBe(1);
        expect(dev.lines).toContain("Watching for changes in content, templates, public, styles");
        const html = await dev.get("/");
        expect(html).toContain("Version one");
        expect(html).toContain("footer one");
        expect(await dev.get("/app.css")).toContain("color:red");
    });

    it("rebuilds once when a nested template changes", async () => {
        await edit("templates/_Footer.jsx", "export default () => <footer>footer two</footer>;");
        expect(await dev.get("/")).toContain("footer two");
    });

    it("rebuilds once when content changes", async () => {
        await edit("content/index.md", "---\ntitle: Home\nexcludeFromCollections: true\n---\n\nVersion two");
        expect(await dev.get("/")).toContain("Version two");
    });

    it("rebuilds once when a stylesheet changes", async () => {
        await edit("styles/app.css", "body { color: blue; }");
        expect(await dev.get("/app.css")).toContain("color:#00f");
    });

    it("rebuilds once when a public file changes", async () => {
        await edit("public/robots.txt", "robots two");
        expect(await dev.get("/robots.txt")).toBe("robots two");
    });

    it("reports a failed build and recovers on the next save", async () => {
        const failures = dev.errors.length;
        writeFileSync(path.join(root, "templates/_Footer.jsx"), "export default () => <footer>;");
        await dev.waitFor(() => dev.errors.length > failures, "the build error");
        expect(dev.child.exitCode).toBeNull();
        await edit("templates/_Footer.jsx", "export default () => <footer>footer three</footer>;");
        expect(await dev.get("/")).toContain("footer three");
    });

    it("ends rapid saves on the last version", async () => {
        const errors = dev.errors.length;
        for (let i = 1; i <= 5; i++) {
            writeFileSync(path.join(root, "content/index.md"), `---\ntitle: Home\n---\n\nRapid ${i}`);
            await sleep(150);
        }
        await dev.waitFor(
            () => dev.lines.at(-1)?.startsWith("Site generated") ?? false,
            "the last rebuild"
        );
        await sleep(SETTLE_MS);
        expect(dev.lines.at(-1)).toMatch(/^Site generated/);
        expect(dev.errors.length).toBe(errors);
        expect(await dev.get("/")).toContain("Rapid 5");
    });

    // Last: it ends the session. pnpm forwards Ctrl-C on top of the
    // terminal's own SIGINT, so two arrive together.
    it("exits cleanly on Ctrl-C, even when the signal arrives twice", async () => {
        const exited = new Promise<number | null>(resolve => dev.child.once("exit", resolve));
        dev.child.kill("SIGINT");
        dev.child.kill("SIGINT");
        expect(await exited).toBe(0);
        expect(dev.lines.at(-1)).toBe("Stopped");
    });
});
