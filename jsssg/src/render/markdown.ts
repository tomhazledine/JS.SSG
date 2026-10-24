import MarkdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import markdownItAttrs from "markdown-it-attrs";
import markdownItDeflist from "markdown-it-deflist";
import markdownItFootnote from "markdown-it-footnote";
import markdownItImplicitFigures from "markdown-it-implicit-figures";

const renderer = new MarkdownIt({ html: true })
    .use(markdownItAnchor)
    .use(markdownItAttrs)
    .use(markdownItFootnote)
    .use(markdownItDeflist)
    .use(markdownItImplicitFigures, { figcaption: true, copyAttrs: "class" })
    .disable("code");

/** Renders Markdown with the same configuration jsssg uses for content. */
export const markdown = (source: string): string => renderer.render(source);
