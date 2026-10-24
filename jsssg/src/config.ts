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
    data: { url: string; [key: string]: unknown };
};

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
