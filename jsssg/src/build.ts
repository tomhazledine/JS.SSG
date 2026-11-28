import { copyFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

import { processImages } from "./assets/images.ts";
import { compileStylesheet, findStyleEntries, styleOutputPath } from "./assets/styles.ts";
import { cleanOutput } from "./clean.ts";
import { resolveConfig, type Config } from "./config.ts";
import { parseFrontmatter } from "./content/frontmatter.ts";
import { buildPagePaths } from "./content/paths.ts";
import { listFiles } from "./content/scan.ts";
import { importFromSite } from "./loader/index.ts";
import {
    activatePipeline,
    createPipeline,
    markdownProcessor,
    type MarkdownPipeline,
    type MarkdownProcessor
} from "./render/markdown.ts";
import { buildFeed } from "./outputs/feed.ts";
import { parseFragment } from "./outputs/html.ts";
import { buildSearchIndex } from "./outputs/search.ts";
import { buildSitemap } from "./outputs/sitemap.ts";
import { renderMdx } from "./render/mdx.tsx";
import { renderPage } from "./render/page.tsx";
import { loadTemplates, type Templates } from "./render/templates.ts";
import { buildSite, paginator } from "./site.ts";
import type { Page, Site } from "./types.ts";
import { version } from "./version.ts";

export type BuildOptions = {
    /** The site directory; config paths resolve against it. */
    root: string;
    /** User config, deep-merged over the defaults. */
    config?: unknown;
    /** Increment between builds in one process to pick up edited templates. */
    generation?: number;
    /** Also process the images dir (v1's `--images`). */
    images?: boolean;
    /** Empty the output dir before writing (keeps `images/` unless `images` is set). */
    clean?: boolean;
    /** Dev server port; the default `data.url` points at it. */
    port?: number;
};

export type BuildResult = {
    outDir: string;
    pages: number;
    /** Content assets and public files copied verbatim. */
    copied: number;
    stylesheets: number;
    /** Image files written, when `images` was requested. */
    images?: number;
    warnings: string[];
};

type Context = {
    root: string;
    config: Config;
    generation: number;
    markdown: { pipeline: MarkdownPipeline; processor: MarkdownProcessor };
    paths: {
        in: string;
        out: string;
        templates: string;
        public: string;
        images: string;
        styles: string | null;
    };
};

const MARKDOWN_EXTENSIONS = new Set([".md", ".mdx"]);

export type SitePaths = Context["paths"];

/** Absolute site dirs for a resolved config. */
export const resolveSitePaths = (root: string, config: Config): SitePaths => ({
    in: path.resolve(root, config.in),
    out: path.resolve(root, config.out),
    templates: path.resolve(root, config.templates),
    public: path.resolve(root, config.public),
    images: path.resolve(root, config.images),
    styles: config.styles ? path.resolve(root, config.styles) : null
});

const createContext = async ({ root, config, generation = 0, port }: BuildOptions): Promise<Context> => {
    const resolved = resolveConfig(config, port);
    // The real path, so paths in messages match the URLs the loader reports.
    const absoluteRoot = await realpath(path.resolve(root));
    const pipeline = await createPipeline(resolved.markdown, async name => {
        const module = await importFromSite(name, absoluteRoot);
        if (typeof module.default !== "function") {
            throw new Error(`Markdown plugin "${name}" has no default export function`);
        }
        return module.default;
    });
    return {
        root: absoluteRoot,
        config: resolved,
        generation,
        markdown: { pipeline, processor: markdownProcessor(pipeline) },
        paths: resolveSitePaths(absoluteRoot, resolved)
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

const renderBody = async (ctx: Context, page: Page, templates: Templates, site: Site) =>
    page.type === "mdx"
        ? renderMdx({ page, templates, site, generation: ctx.generation, pipeline: ctx.markdown.pipeline })
        : String(await ctx.markdown.processor.process(page.markdown));

const copyInto = async (source: string, target: string) => {
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
};

const writeInto = async (target: string, data: string) => {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
};

const settle = async <T>(tasks: Promise<T>[]) => {
    const results = await Promise.allSettled(tasks);
    return {
        values: results.flatMap(r => (r.status === "fulfilled" ? [r.value] : [])),
        errors: results.flatMap(r => (r.status === "rejected" ? [r.reason as Error] : []))
    };
};

export const build = async (options: BuildOptions): Promise<BuildResult> => {
    const ctx = await createContext(options);
    // Templates calling `markdown()` render with the site's pipeline.
    const restorePipeline = activatePipeline(ctx.markdown.pipeline, ctx.markdown.processor);
    try {
        return await buildSiteFiles(ctx, options);
    } finally {
        restorePipeline();
    }
};

const buildSiteFiles = async (ctx: Context, options: BuildOptions): Promise<BuildResult> => {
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
                return { page, html, content };
            } catch (error) {
                const { message } = error as Error;
                if (message.startsWith(page.sourcePath)) throw error;
                throw new Error(`${page.sourcePath}: ${message}`, { cause: error });
            }
        })
    );
    if (rendered.errors.length) failWith(rendered.errors, "rendering pages");

    // Feed, sitemap and search reuse each page's single render (SPEC §2.7).
    const outputs = new Map<string, string>();
    const { config } = ctx;
    if (config.rss || config.search) {
        const trees = rendered.values.map(({ page, content }) => ({ page, tree: parseFragment(content) }));
        if (config.rss) {
            const posts = new Set(site.posts);
            outputs.set(
                "feed.xml",
                buildFeed({
                    posts: trees.filter(({ page }) => posts.has(page)),
                    data: config.data,
                    version
                })
            );
        }
        if (config.search) {
            outputs.set("search-data.json", JSON.stringify(buildSearchIndex(trees, config.searchFields)));
        }
    }
    if (config.sitemap) outputs.set("sitemap.xml", buildSitemap(pages, config.data.url));

    const { styles: stylesDir } = ctx.paths;
    const styleEntries = stylesDir ? await findStyleEntries(stylesDir) : [];
    const compiled = await settle(
        styleEntries.map(async entry => ({
            outputPath: path.join(ctx.paths.out, styleOutputPath(entry, ctx.config.appName)),
            css: await compileStylesheet({
                root: ctx.root,
                file: path.join(stylesDir!, entry),
                target: ctx.config.cssTarget,
                transform: ctx.config.transformStyles,
                warnings
            })
        }))
    );
    if (compiled.errors.length) failWith(compiled.errors, "compiling stylesheets");

    if (options.clean) {
        const { out, ...sources } = ctx.paths;
        await cleanOutput(out, {
            protect: [ctx.root, ...Object.values(sources).filter((dir): dir is string => dir !== null)],
            // Images are only regenerated with `--images`.
            keep: options.images ? [] : ["images"]
        });
    }

    // Everything is rendered and compiled before anything is written, so a
    // failed build leaves the output untouched. Later steps win on collisions,
    // as in v1: generated pages and content assets, then public files, then
    // stylesheets.
    const generated = new Set<string>();
    await Promise.all([
        ...rendered.values.map(({ page, html }) => {
            generated.add(page.filePath);
            return writeInto(page.filePath, html);
        }),
        ...assetFiles.map(file => {
            const target = path.join(ctx.paths.out, file);
            generated.add(target);
            return copyInto(path.join(ctx.paths.in, file), target);
        }),
        ...[...outputs].map(([file, data]) => {
            const target = path.join(ctx.paths.out, file);
            generated.add(target);
            return writeInto(target, data);
        })
    ]);

    const publicFiles = await listFiles(ctx.paths.public, undefined, { everything: true });
    await Promise.all(
        publicFiles.map(file => {
            const target = path.join(ctx.paths.out, file);
            if (generated.has(target)) {
                warnings.push(`${path.join(ctx.paths.public, file)} replaces generated output at ${target}`);
            }
            return copyInto(path.join(ctx.paths.public, file), target);
        })
    );

    await Promise.all(compiled.values.map(({ outputPath, css }) => writeInto(outputPath, css)));

    let images: number | undefined;
    if (options.images) {
        const processed = await processImages({
            imagesDir: ctx.paths.images,
            outDir: ctx.paths.out,
            sizes: ctx.config.imageSizes
        });
        warnings.push(...processed.warnings);
        images = processed.written;
    }

    return {
        outDir: ctx.paths.out,
        pages: pages.length,
        copied: assetFiles.length + publicFiles.length,
        stylesheets: compiled.values.length,
        ...(images === undefined ? {} : { images }),
        warnings
    };
};
