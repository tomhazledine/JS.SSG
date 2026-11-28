import { readFile } from "node:fs/promises";
import path from "node:path";

import { build as esbuild, type Message, type Plugin } from "esbuild";

import type { TransformStyles } from "../config.ts";
import { listFiles } from "../content/scan.ts";
import { importFromSite } from "../loader/index.ts";

const ENTRY_EXTENSIONS = new Set([".css", ".scss", ".sass"]);

export type CompiledStylesheet = { outputPath: string; css: string };

/** Entry stylesheets: `.css`/`.scss`/`.sass` files with no `_` in their path. */
export const findStyleEntries = async (stylesDir: string): Promise<string[]> =>
    (await listFiles(stylesDir))
        .filter(file => ENTRY_EXTENSIONS.has(path.extname(file)))
        .filter(file => !file.split("/").some(segment => segment.startsWith("_")));

export const styleOutputPath = (entry: string, appName: string | false): string => {
    const { dir, name } = path.posix.parse(entry);
    return path.posix.join(dir, `${appName ? `${appName}.` : ""}${name}.css`);
};

// Leave url() references exactly as written (fonts, images, data URIs), as
// Sass did. Only @import rules are bundled.
const keepUrls: Plugin = {
    name: "jsssg-keep-urls",
    setup(build) {
        build.onResolve({ filter: /.*/ }, args =>
            args.kind === "url-token" ? { path: args.path, external: true } : undefined
        );
    }
};

const formatMessage = (message: Message, fallbackFile: string) => {
    const location = message.location;
    const where = location
        ? `${location.file || fallbackFile}:${location.line}:${location.column + 1}`
        : fallbackFile;
    return `${where}: ${message.text}`;
};

type SassModule = {
    compile: (
        file: string,
        options: {
            style: "expanded";
            verbose: boolean;
            logger: { warn: (message: string, options: { deprecation: boolean; deprecationType?: { id: string } }) => void; debug: () => void };
        }
    ) => { css: string };
};

const loadSass = async (root: string, file: string): Promise<SassModule> => {
    try {
        return (await importFromSite("sass", root)) as unknown as SassModule;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ERR_MODULE_NOT_FOUND") throw error;
        throw new Error(
            `${file} is Sass, but this site doesn't have the "sass" package installed. ` +
                `Add it to the site's devDependencies (e.g. pnpm add -D sass).`
        );
    }
};

/** Compiles Sass, collapsing repeated deprecation warnings into one line each. */
const compileSass = async (root: string, file: string, warnings: string[]): Promise<string> => {
    const sass = await loadSass(root, file);
    const deprecations = new Map<string, { count: number; first: string }>();
    const { css } = sass.compile(file, {
        style: "expanded",
        // Pass every warning through; repeated deprecations are collapsed below.
        verbose: true,
        logger: {
            warn(message, { deprecation, deprecationType }) {
                const firstLine = message.split("\n")[0] ?? message;
                if (!deprecation) return void warnings.push(`${file}: Sass: ${firstLine}`);
                const id = deprecationType?.id ?? "deprecation";
                const seen = deprecations.get(id);
                if (seen) seen.count++;
                else deprecations.set(id, { count: 1, first: firstLine });
            },
            debug() {}
        }
    });
    for (const [id, { count, first }] of deprecations) {
        warnings.push(`${file}: Sass deprecation "${id}" ×${count}: ${first}`);
    }
    return css;
};

/**
 * Compiles one entry: Sass first for `.scss`/`.sass`, then esbuild bundles
 * local @imports, lowers syntax to `target`, and minifies.
 */
export const compileStylesheet = async ({
    root,
    file,
    target,
    transform,
    warnings
}: {
    root: string;
    file: string;
    target: string[];
    transform?: TransformStyles | undefined;
    warnings: string[];
}): Promise<string> => {
    const isSass = path.extname(file) !== ".css";
    const compiled = isSass ? await compileSass(root, file, warnings) : await readFile(file, "utf8");
    const source = transform ? await transform(compiled, { file }) : compiled;
    if (typeof source !== "string") throw new Error(`${file}: transformStyles must return CSS as a string`);

    try {
        const result = await esbuild({
            stdin: { contents: source, resolveDir: path.dirname(file), sourcefile: file, loader: "css" },
            bundle: true,
            minify: true,
            target,
            write: false,
            logLevel: "silent",
            plugins: [keepUrls]
        });
        warnings.push(...result.warnings.map(message => formatMessage(message, file)));
        return result.outputFiles[0]?.text ?? "";
    } catch (error) {
        const messages = (error as { errors?: Message[] }).errors;
        if (!messages?.length) throw error;
        throw new Error(messages.map(message => formatMessage(message, file)).join("\n"), { cause: error });
    }
};
