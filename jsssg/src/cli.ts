import path from "node:path";
import { parseArgs } from "node:util";

import { build, resolveSitePaths } from "./build.ts";
import { loadConfigFile } from "./config-file.ts";
import { DEFAULT_PORT, resolveConfig } from "./config.ts";
import { listenForQuitKeys } from "./keys.ts";
import { serve } from "./server/index.ts";
import { version } from "./version.ts";
import { createRebuilder, watchDirs } from "./watch/index.ts";

const USAGE = `Usage: jsssg [options]

Builds the site in the current directory.

Options:
  --serve      Serve the built site locally (default port ${DEFAULT_PORT})
  --watch      Rebuild when content, templates, styles or public files change
  --port=N     Port for --serve; moves up if it's taken (0 picks any free port)
  --clean      Empty the output dir before writing (keeps images/ unless --images)
  --images     Also process the images dir
  --verbose    Print more detail about each build
  --version    Print the jsssg version
  --help       Print this help`;

const OPTIONS = {
    serve: { type: "boolean" },
    watch: { type: "boolean" },
    port: { type: "string" },
    clean: { type: "boolean" },
    images: { type: "boolean" },
    verbose: { type: "boolean" },
    version: { type: "boolean" },
    help: { type: "boolean" }
} as const;

class UsageError extends Error {}

/** Strict: only `--flag` and `--flag=value`; anything else fails (SPEC §2.4). */
const readFlags = (args: string[]) => {
    try {
        return parseArgs({ args, options: OPTIONS, strict: true, allowPositionals: false }).values;
    } catch (error) {
        throw new UsageError(`${(error as Error).message}\n\n${USAGE}`, { cause: error });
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

const parsePort = (value: string | undefined): number => {
    if (value === undefined) return DEFAULT_PORT;
    const port = Number(value);
    if (value.trim() === "" || !Number.isInteger(port) || port < 0 || port > 65535) {
        throw new UsageError(`Invalid --port=${value}: expected a port number between 0 and 65535`);
    }
    return port;
};

const main = async (args: string[]): Promise<void> => {
    const flags = readFlags(args);
    if (flags.help) {
        console.log(USAGE);
        return;
    }
    if (flags.version) {
        console.log(version);
        return;
    }

    const root = process.cwd();
    const requestedPort = parsePort(flags.port);
    let port = requestedPort;
    const { images = false, clean = false, verbose = false, watch: watching, serve: serving } = flags;

    // Read once: config edits need a restart.
    const loaded = await loadConfigFile(root);
    const { config } = loaded;
    for (const warning of loaded.warnings) console.warn(`warning: ${warning}`);
    if (verbose) console.log(`Config: ${loaded.file ?? "none (using defaults)"}`);

    const run = async (generation: number): Promise<boolean> => {
        const started = performance.now();
        try {
            const result = await build({
                root,
                config,
                generation,
                port,
                clean,
                // Image processing is slow and its inputs rarely change, so
                // it runs with the first build only.
                images: images && generation === 0
            });
            for (const warning of result.warnings) console.warn(`warning: ${warning}`);
            if (verbose) {
                const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
                const counts = [
                    count(result.pages, "page"),
                    `${count(result.copied, "file")} copied`,
                    count(result.stylesheets, "stylesheet"),
                    ...(result.images === undefined ? [] : [count(result.images, "image")])
                ];
                console.log(counts.join(", "));
            }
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
        if (keys.active()) console.log("Press q to stop");
    }
};

try {
    await main(process.argv.slice(2));
} catch (error) {
    printError(error);
    // 2 for a bad command line, as most CLIs do; 1 for everything else.
    process.exitCode = error instanceof UsageError ? 2 : 1;
}
