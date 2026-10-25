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

export type PaginationLinks = {
    /** The next newer page, or `false` at the newest end. */
    next: Page | false;
    /** The next older page, or `false` at the oldest end. */
    prev: Page | false;
};

/**
 * `false` for pages without a `date`. Otherwise `all` steps through every
 * dated post, and each collection the page belongs to has links per value,
 * e.g. `pagination.tags.articles`.
 */
export type Pagination =
    | false
    | {
          all: PaginationLinks;
          [collection: string]: PaginationLinks | Record<string, PaginationLinks>;
      };

export type Collections = {
    /** Every value used for each collection key, in first-seen order. */
    keys: Record<string, Array<string | number>>;
    /** Pages per collection key and value, newest first; standalone pages excluded. */
    pages: Record<string, Record<string, Page[]>>;
};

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
    collections: Collections;
};

export type PageProps = {
    /** The rendered page body as an HTML string. */
    content: string;
    page: Frontmatter & { url: string; pagination: Pagination };
    site: Site;
};
