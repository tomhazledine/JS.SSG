import type { Config } from "./config.ts";
import type { Page, Site } from "./types.ts";

// Collections are added in T8.
export const buildSite = (config: Config, pages: Page[]): Site => ({
    ...config.data,
    allPages: pages,
    pages: pages.filter(page => page.frontmatter.excludeFromCollections),
    posts: pages.filter(page => !page.frontmatter.excludeFromCollections)
});
