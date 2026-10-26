import { readFile } from "node:fs/promises";

import { build } from "./build.ts";
import { version } from "./version.ts";

// Minimal until T12 (config file resolution, flags, error reporting).
const readConfig = async (): Promise<unknown> => {
    try {
        return JSON.parse(await readFile("config.json", "utf8"));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw error;
    }
};

const printError = (error: unknown): void => {
    if (error instanceof AggregateError) {
        console.error(error.message);
        for (const inner of error.errors) printError(inner);
        return;
    }
    console.error(error instanceof Error ? error.message : error);
};

const args = process.argv.slice(2);

if (args.includes("--version")) {
    console.log(version);
} else {
    try {
        const result = await build({
            root: process.cwd(),
            config: await readConfig(),
            images: args.includes("--images")
        });
        for (const warning of result.warnings) console.warn(`warning: ${warning}`);
        console.log(`Site generated at "${result.outDir}"`);
    } catch (error) {
        printError(error);
        process.exitCode = 1;
    }
}
