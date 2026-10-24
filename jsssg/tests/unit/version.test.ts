import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { version } from "../../src/index.ts";

it("exports the package version", () => {
    const packageJson = JSON.parse(
        readFileSync(new URL("../../package.json", import.meta.url), "utf8")
    );
    expect(version).toBe(packageJson.version);
});
