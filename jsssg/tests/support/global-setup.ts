import { execFileSync } from "node:child_process";
import path from "node:path";

// Integration tests run built output in child processes (Node can't run
// jsssg's own .tsx sources), so compile once before any test runs.
export default function setup(): void {
    const root = path.resolve(import.meta.dirname, "../..");
    execFileSync(path.join(root, "node_modules/.bin/tsc"), ["-p", root], { stdio: "inherit" });
}
