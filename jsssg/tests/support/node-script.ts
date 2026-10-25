import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, "../..");
// Child processes run the compiled package, built by global-setup.ts.
export const LOADER_URL = new URL("../../dist/loader/index.js", import.meta.url).href;
export const PREACT_URL = new URL("./preact.ts", import.meta.url).href;

export const makeSite = () => mkdtempSync(path.join(tmpdir(), "jsssg-test-"));

export const writeFiles = async (
    root: string,
    files: Record<string, string>
): Promise<void> => {
    for (const [file, contents] of Object.entries(files)) {
        const target = path.join(root, file);
        await mkdir(path.dirname(target), { recursive: true });
        writeFileSync(target, contents);
    }
};

// Runs an ES module script in a fresh Node process, with `root` as its
// working directory (Vitest's own module runner would bypass Node's module
// hooks). The script lives in its own temp dir so it never lands in a real
// site, and reports its result by printing JSON on its last line.
export const runNodeScript = (root: string, script: string): unknown => {
    const scriptDir = mkdtempSync(path.join(tmpdir(), "jsssg-script-"));
    const file = path.join(scriptDir, "script.mjs");
    writeFileSync(file, script);
    try {
        const stdout = execFileSync(process.execPath, [file], {
            cwd: root,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"]
        });
        return JSON.parse(stdout.trim().split("\n").at(-1) ?? "null");
    } catch (error) {
        const { stderr, stdout } = error as { stderr?: string; stdout?: string };
        throw new Error(`node script failed:\n${stderr ?? ""}\n${stdout ?? ""}`);
    } finally {
        rmSync(scriptDir, { recursive: true, force: true });
    }
};
