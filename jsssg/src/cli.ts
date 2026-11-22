import { readFile } from "node:fs/promises";
import path from "node:path";

import { build, resolveSitePaths } from "./build.ts";
import { DEFAULT_PORT, resolveConfig } from "./config.ts";
import { listenForQuitKeys } from "./keys.ts";
import { serve } from "./server/index.ts";
import { version } from "./version.ts";
import { createRebuilder, watchDirs } from "./watch/index.ts";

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

const parsePort = (args: string[]): number => {
    const flag = args.findLast(arg => arg.startsWith("--port="));
    if (!flag) return DEFAULT_PORT;
    const port = Number(flag.slice("--port=".length));
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`Invalid ${flag}: expected a port number between 0 and 65535`);
    }
    return port;
};

const main = async (args: string[]): Promise<void> => {
    if (args.includes("--version")) {
        console.log(version);
        return;
    }

    const root = process.cwd();
    const config = await readConfig();
    const requestedPort = parsePort(args);
    let port = requestedPort;
    const images = args.includes("--images");
    const watching = args.includes("--watch");
    const serving = args.includes("--serve");

    const run = async (generation: number): Promise<boolean> => {
        const started = performance.now();
        try {
            const result = await build({
                root,
                config,
                generation,
                port,
                // Image processing is slow and its inputs rarely change, so
                // it runs with the first build only.
                images: images && generation === 0
            });
            for (const warning of result.warnings) console.warn(`warning: ${warning}`);
            const ms = Math.round(performance.now() - started);
            console.log(`Site generated at "${result.outDir}" in ${ms}ms`);
            return true;
        } catch (error) {
            printError(error);
            return false;
        }
    };

    if (!watching && !serving) {
        if (!(await run(0))) process.exitCode = 1;
        return;
    }

    const paths = resolveSitePaths(root, resolveConfig(config, port));
    const cleanups: (() => void | Promise<void>)[] = [];

    // Ctrl-C ends a dev session normally: stop watching, let a running build
    // finish writing, close the server, exit 0 (so pnpm doesn't report a
    // failure). Package managers forward the signal the terminal already
    // sent, so a repeat within a second is ignored; a later one force-quits.
    let stopping: number | undefined;
    const shutdown = async () => {
        if (stopping !== undefined) {
            if (performance.now() - stopping > 1000) process.exit(130);
            return;
        }
        stopping = performance.now();
        process.stdout.write("\n");
        for (const cleanup of cleanups.toReversed()) await cleanup();
        console.log("Stopped");
        process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);

    // Listen before the first build: if the port is taken the server moves
    // up, and the default `data.url` should point where it actually is.
    if (serving) {
        const server = await serve({ dir: paths.out, port: requestedPort });
        port = server.port;
        cleanups.push(server.close);
        if (requestedPort !== 0 && port !== requestedPort) {
            console.log(`Port ${requestedPort} is in use, using ${port} instead`);
        }
        console.log(`Serving "${paths.out}" at ${server.url}`);
    }

    // In dev mode a failed build is reported and the process carries on.
    await run(0);

    if (watching) {
        let generation = 0;
        const rebuilder = createRebuilder(async () => {
            generation += 1;
            await run(generation);
        });
        const watcher = watchDirs(
            [paths.in, paths.templates, paths.public, ...(paths.styles ? [paths.styles] : [])],
            file => {
                console.log(`File changed: ${path.relative(root, file)}`);
                rebuilder.trigger();
            },
            { ignore: [paths.out] }
        );
        cleanups.push(() => {
            watcher.close();
            rebuilder.close();
            return rebuilder.idle();
        });
        const dirs = watcher.dirs.map(dir => path.relative(root, dir) || ".");
        console.log(`Watching for changes in ${dirs.join(", ")}`);
    }

    // Registered last so it runs first, handing the terminal back before
    // anything else is printed.
    const keys = listenForQuitKeys(() => void shutdown());
    if (keys) {
        cleanups.push(keys.stop);
        if (keys.active()) console.log("Press q or Esc to stop");
    }
};

try {
    await main(process.argv.slice(2));
} catch (error) {
    printError(error);
    process.exitCode = 1;
}
