import type { ComponentType } from "preact";

import { importSiteModule, precompileMdx } from "../loader/index.ts";
import type { Page, Site } from "../types.ts";
import { renderToHtml } from "./html.ts";
import type { MarkdownPipeline } from "./markdown.ts";
import type { Templates } from "./templates.ts";

type MdxContent = ComponentType<{
    components: Record<string, unknown>;
    page: Page;
    site: Site;
}>;

/**
 * Renders an MDX page's body. Every template is available as a component,
 * and `page` (the page record, not the layout's `page` prop) and `site` are in
 * scope as bare identifiers.
 */
export const renderMdx = async ({
    page,
    templates,
    site,
    generation,
    pipeline
}: {
    page: Page;
    templates: Templates;
    site: Site;
    generation: number;
    pipeline: MarkdownPipeline;
}): Promise<string> => {
    await precompileMdx(page.sourcePath, pipeline);
    const module = await importSiteModule(page.sourcePath, generation);
    const Content = module.default as MdxContent;
    return renderToHtml(
        <Content components={Object.fromEntries(templates)} page={page} site={site} />
    );
};
