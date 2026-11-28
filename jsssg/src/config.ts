import type { MarkdownConfig } from "./render/markdown.ts";

/**
 * Receives each entry stylesheet's CSS after Sass (if any) and before
 * esbuild, and returns CSS (SPEC §2.5). JS/TS config only.
 */
export type TransformStyles = (css: string, context: { file: string }) => string | Promise<string>;

export type Config = {
    appName: string | false;
    in: string;
    out: string;
    templates: string;
    images: string;
    public: string;
    styles: string | false;
    ignore: string;
    collections: string[];
    search: boolean;
    searchFields: string[];
    rss: boolean;
    sitemap: boolean;
    /** esbuild browser targets for stylesheets. */
    cssTarget: string[];
    /** Widths generated for jpg/png images by `--images`. */
    imageSizes: number[];
    transformStyles?: TransformStyles;
    /** Markdown plugins and highlighting (SPEC §2.6). */
    markdown: MarkdownConfig;
    data: { url: string; [key: string]: unknown };
};

// Roughly browserslist `defaults`: Chrome/Edge 109 (the last Windows 7
// release), Firefox ESR 115, Safari 15.6.
export const DEFAULT_CSS_TARGET = ["chrome109", "edge109", "firefox115", "safari15.6", "ios15.6"];

export const DEFAULT_PORT = 8080;

export const defaultConfig = (port = DEFAULT_PORT): Config => ({
    appName: false,
    in: "content",
    out: "build",
    templates: "templates",
    images: "images",
    public: "public",
    styles: false,
    ignore: "drafts",
    collections: ["categories", "tags"],
    search: true,
    searchFields: ["title"],
    rss: true,
    sitemap: true,
    cssTarget: DEFAULT_CSS_TARGET,
    imageSizes: [600, 400, 200, 160, 100],
    markdown: { remarkPlugins: [], rehypePlugins: [], highlight: true },
    data: { url: `http://localhost:${port}/` }
});

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** Objects merge recursively; everything else (arrays included) replaces. */
export const mergeDeep = (
    target: Record<string, unknown>,
    source: Record<string, unknown>
): Record<string, unknown> => {
    const merged: Record<string, unknown> = { ...target };
    for (const [key, value] of Object.entries(source)) {
        const existing = merged[key];
        merged[key] =
            isPlainObject(existing) && isPlainObject(value)
                ? mergeDeep(existing, value)
                : value;
    }
    return merged;
};

export const resolveConfig = (user: unknown = {}, port = DEFAULT_PORT): Config => {
    if (!isPlainObject(user)) throw new Error("jsssg config must be an object");
    return mergeDeep(defaultConfig(port), user) as Config;
};
