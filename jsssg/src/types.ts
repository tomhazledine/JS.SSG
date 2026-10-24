export type Frontmatter = {
    layout?: string;
    permalink?: string;
    date?: string;
    title?: string;
    excludeFromCollections?: boolean;
    hideFromSearch?: boolean;
    [key: string]: unknown;
};

export type Page = {
    type: "markdown" | "mdx";
    frontmatter: Frontmatter;
    /** The page body: everything after the frontmatter. */
    markdown: string;
    url: string;
    /** Absolute output path. */
    filePath: string;
    /** Absolute source path. */
    sourcePath: string;
};

// Refined with collection pagination in T8.
export type Pagination = false | Record<string, unknown>;

/**
 * Passed to every template and MDX page. `config.data` is spread in at the
 * top level.
 *
 * `excludeFromCollections: true` does double duty: it marks a page as a
 * standalone page (in `pages`, not `posts`) and keeps it out of collection
 * groups and the RSS feed.
 */
export type Site = {
    [key: string]: unknown;
    allPages: Page[];
    /** Standalone pages: those with `excludeFromCollections: true`. */
    pages: Page[];
    /** Everything else: dated, collection-member content. */
    posts: Page[];
};

export type PageProps = {
    /** The rendered page body as an HTML string. */
    content: string;
    page: Frontmatter & { url: string; pagination: Pagination };
    site: Site;
};
