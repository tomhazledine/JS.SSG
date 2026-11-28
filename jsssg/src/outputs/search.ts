import type { Root } from "hast";

import type { Page } from "../types.ts";
import { plainText } from "./html.ts";

const MAX_LINE = 240;

/** Splits text into lines of at most `limit` characters at word boundaries. */
export const wrapWords = (text: string, limit = MAX_LINE): string[] => {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/).filter(Boolean)) {
        if (line && line.length + 1 + word.length > limit) {
            lines.push(line);
            line = word;
        } else {
            line = line ? `${line} ${word}` : word;
        }
    }
    if (line) lines.push(line);
    return lines;
};

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

/** Sentences of a page's rendered text, each at most 240 characters. */
export const searchContent = (tree: Root): string[] =>
    [...segmenter.segment(plainText(tree))].flatMap(({ segment }) => wrapWords(segment));

export type SearchEntry = Record<string, unknown> & { url: string; content: string[] };

export const buildSearchIndex = (
    pages: Array<{ page: Page; tree: Root }>,
    fields: string[]
): SearchEntry[] =>
    pages
        .filter(({ page }) => !page.frontmatter.hideFromSearch)
        .map(({ page, tree }) => ({
            ...Object.fromEntries(fields.map(field => [field, page.frontmatter[field]])),
            url: page.url,
            content: searchContent(tree)
        }));
