import { renderToString } from "preact-render-to-string";

import type { Page, Pagination, Site } from "../types.ts";
import DefaultMain from "./default-main.tsx";
import type { Template, Templates } from "./templates.ts";

const FALLBACK_LAYOUT = "Main";

/** Frontmatter `layout`, then a template named `Main`, then the built-in default. */
export const resolveLayout = (page: Page, templates: Templates): Template =>
    templates.get(page.frontmatter.layout ?? FALLBACK_LAYOUT) ??
    templates.get(FALLBACK_LAYOUT) ??
    DefaultMain;

export const renderPage = ({
    page,
    content,
    templates,
    site,
    pagination
}: {
    page: Page;
    content: string;
    templates: Templates;
    site: Site;
    pagination: Pagination;
}): string => {
    const Layout = resolveLayout(page, templates);
    const props = {
        content,
        page: { ...page.frontmatter, url: page.url, pagination },
        site
    };
    return `<!DOCTYPE html>${renderToString(<Layout {...props} />)}`;
};
