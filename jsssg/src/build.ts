import { copyFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

import { resolveConfig, type Config } from "./config.ts";
import { parseFrontmatter } from "./content/frontmatter.ts";
import { buildPagePaths } from "./content/paths.ts";
import { listFiles } from "./content/scan.ts";
import { markdown } from "./render/markdown.ts";
import { renderMdx } from "./render/mdx.tsx";
import { renderPage } from "./render/page.tsx";
import { loadTemplates, type Templates } from "./render/templates.ts";
import { buildSite, paginator } from "./site.ts";
import type { Page, Site } from "./types.ts";

export type BuildOptions = {
    /** The site directory; config paths resolve against it. */
    root: string;
    /** User config, deep-merged over the defaults. */
    config?: unknown;
    /** Increment between builds in one process to pick up edited templates. */
    generation?: number;
};

export type BuildResult = {
    outDir: string;
    pages: number;
    copied: number;
    warnings: string[];
};

type Context = {
    root: string;
    config: Config;
    generation: number;
    paths: { in: string; out: string; templates: string };
};

const MARKDOWN_EXTENSIONS = new Set([".md", ".mdx"]);

const createContext = async ({ root, config, generation = 0 }: BuildOptions): Promise<Context> => {
    const resolved = resolveConfig(config);
    // The real path, so paths in messages match the URLs the loader reports.
    const absoluteRoot = await realpath(path.resolve(root));
    return {
        root: absoluteRoot,
        config: resolved,
        generation,
        paths: {
            in: path.resolve(absoluteRoot, resolved.in),
            out: path.resolve(absoluteRoot, resolved.out),
            templates: path.resolve(absoluteRoot, resolved.templates)
        }
    };
};

const failWith = (errors: Error[], stage: string): never => {
    throw new AggregateError(errors, `Build failed: ${errors.length} error(s) while ${stage}`);
};

const readPage = async (ctx: Context, file: string): Promise<Page> => {
    const sourcePath = path.join(ctx.paths.in, file);
    const source = await readFile(sourcePath, "utf8");
    const { frontmatter, body } = parseFrontmatter(source, sourcePath);
    const { url, outputPath } = buildPagePaths(file, frontmatter.permalink);
    return {
        type: path.extname(file) === ".md" ? "markdown" : "mdx",
        frontmatter,
        markdown: body,
        url,
        filePath: path.join(ctx.paths.out, outputPath),
        sourcePath
    };
};

const renderBody = (ctx: Context, page: Page, templates: Templates, site: Site) =>
    page.type === "mdx"
        ? renderMdx({ page, templates, site, generation: ctx.generation })
        : markdown(page.markdown);

const settle = async <T>(tasks: Promise<T>[]) => {
    const results = await Promise.allSettled(tasks);
    return {
        values: results.flatMap(r => (r.status === "fulfilled" ? [r.value] : [])),
        errors: results.flatMap(r => (r.status === "rejected" ? [r.reason as Error] : []))
    };
};

export const build = async (options: BuildOptions): Promise<BuildResult> => {
    const ctx = await createContext(options);
    const warnings: string[] = [];

    const files = await listFiles(ctx.paths.in, ctx.config.ignore);
    const contentFiles = files.filter(file => MARKDOWN_EXTENSIONS.has(path.extname(file)));
    const assetFiles = files.filter(file => !MARKDOWN_EXTENSIONS.has(path.extname(file)));

    const read = await settle(contentFiles.map(file => readPage(ctx, file)));
    if (read.errors.length) failWith(read.errors, "reading content");
    const pages = read.values;

    const templates = await loadTemplates(ctx.paths.templates, ctx.generation);
    const site = buildSite(ctx.config, pages);
    const paginate = paginator(site);

    for (const page of pages) {
        const layout = page.frontmatter.layout;
        if (layout !== undefined && !templates.has(String(layout))) {
            warnings.push(`${page.sourcePath}: layout "${layout}" not found, using the fallback`);
        }
    }

    const rendered = await settle(
        pages.map(async page => {
            try {
                const content = await renderBody(ctx, page, templates, site);
                const html = renderPage({ page, content, templates, site, pagination: paginate(page) });
                return { page, html };
            } catch (error) {
                const { message } = error as Error;
                if (message.startsWith(page.sourcePath)) throw error;
                throw new Error(`${page.sourcePath}: ${message}`, { cause: error });
            }
        })
    );
    if (rendered.errors.length) failWith(rendered.errors, "rendering pages");

    await Promise.all([
        ...rendered.values.map(async ({ page, html }) => {
            await mkdir(path.dirname(page.filePath), { recursive: true });
            await writeFile(page.filePath, html);
        }),
        ...assetFiles.map(async file => {
            const target = path.join(ctx.paths.out, file);
            await mkdir(path.dirname(target), { recursive: true });
            await copyFile(path.join(ctx.paths.in, file), target);
        })
    ]);

    return {
        outDir: ctx.paths.out,
        pages: pages.length,
        copied: assetFiles.length,
        warnings
    };
};
