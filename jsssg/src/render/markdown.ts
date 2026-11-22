import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { defListHastHandlers, remarkDefinitionList } from "remark-definition-list";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype, { type Options as RemarkRehypeOptions } from "remark-rehype";
import { unified, type Pluggable, type PluggableList, type Processor } from "unified";

/**
 * A plugin as written in config: a plugin, `[plugin, options]`, or the same
 * with a package name, resolved from the site's own dependencies.
 */
export type PluginEntry = Pluggable | string | [string, ...unknown[]];

export type MarkdownConfig = {
    remarkPlugins?: PluginEntry[];
    rehypePlugins?: PluginEntry[];
    /** `false` drops rehype-highlight, e.g. to use another highlighter. */
    highlight?: boolean;
};

/** The plugins shared by `.md`, `.mdx` and `markdown()` (SPEC §2.6). */
export type MarkdownPipeline = {
    remarkPlugins: PluggableList;
    rehypePlugins: PluggableList;
    remarkRehypeOptions: RemarkRehypeOptions;
};

/** Indented code blocks are off, as in MDX (and v1's markdown-it). */
function disableIndentedCode(this: Processor) {
    const data = this.data() as { micromarkExtensions?: unknown[] };
    (data.micromarkExtensions ??= []).push({ disable: { null: ["codeIndented"] } });
}

const resolveEntry = async (
    entry: PluginEntry,
    load: (name: string) => Promise<unknown>
): Promise<Pluggable> => {
    const [plugin, ...options] = Array.isArray(entry) ? entry : [entry];
    if (typeof plugin !== "string") return entry as Pluggable;
    return [await load(plugin), ...options] as Pluggable;
};

/**
 * Builds a pipeline from the `markdown` config. Site plugins run after the
 * defaults; `load` resolves package-name entries.
 */
export const createPipeline = async (
    { remarkPlugins = [], rehypePlugins = [], highlight = true }: MarkdownConfig = {},
    load: (name: string) => Promise<unknown> = name => Promise.reject(new Error(`Can't load "${name}"`))
): Promise<MarkdownPipeline> => ({
    remarkPlugins: [
        disableIndentedCode,
        remarkGfm,
        remarkDefinitionList,
        ...(await Promise.all(remarkPlugins.map(entry => resolveEntry(entry, load))))
    ],
    rehypePlugins: [
        rehypeSlug,
        ...(highlight ? [rehypeHighlight] : []),
        ...(await Promise.all(rehypePlugins.map(entry => resolveEntry(entry, load))))
    ],
    remarkRehypeOptions: { handlers: defListHastHandlers }
});

export const DEFAULT_PIPELINE = await createPipeline();

/** The `.md` processor: Markdown → HTML, with raw HTML parsed into the tree. */
export const markdownProcessor = (pipeline: MarkdownPipeline) =>
    unified()
        .use(remarkParse)
        .use(pipeline.remarkPlugins)
        .use(remarkRehype, { ...pipeline.remarkRehypeOptions, allowDangerousHtml: true })
        .use(rehypeRaw)
        .use(pipeline.rehypePlugins)
        // `&lt;` rather than `&#x3C;`, as Preact writes it for .mdx.
        .use(rehypeStringify, { characterReferences: { useNamedReferences: true } })
        .freeze();

export type MarkdownProcessor = ReturnType<typeof markdownProcessor>;

// `markdown()` is imported from `jsssg` by templates, so it can't be handed
// the site's config. `build()` installs the site's pipeline here for its
// duration (one site builds per process); otherwise the defaults apply.
let active = { pipeline: DEFAULT_PIPELINE, processor: markdownProcessor(DEFAULT_PIPELINE) };

/** The pipeline `markdown()` and MDX compiled outside a build use. */
export const activePipeline = (): MarkdownPipeline => active.pipeline;

/** Makes `pipeline` the active one; returns a function restoring the previous. */
export const activatePipeline = (pipeline: MarkdownPipeline, processor = markdownProcessor(pipeline)) => {
    const previous = active;
    active = { pipeline, processor };
    return () => {
        active = previous;
    };
};

/** Renders Markdown exactly as the site's `.md` content is rendered. */
export const markdown = (source: string): string => {
    try {
        return String(active.processor.processSync(source));
    } catch (error) {
        if (!/finished async/.test((error as Error).message)) throw error;
        throw new Error(
            "markdown() is synchronous, but a configured Markdown plugin is async. " +
                "Use a synchronous plugin, or move this Markdown into content.",
            { cause: error }
        );
    }
};
