import type { Root } from "hast";

import type { Page } from "../types.ts";
import { feedHtml } from "./html.ts";
import { escapeXml, pageDate, textElement, XML_DECLARATION } from "./xml.ts";

export type FeedData = {
    url: string;
    title?: unknown;
    summary?: unknown;
    author?: unknown;
    authorEmail?: unknown;
};

const atomDate = (date: string) => `${date}T00:00:00Z`;

const authorElement = ({ author, authorEmail }: FeedData) =>
    author || authorEmail
        ? `<author>${textElement("name", author)}${textElement("email", authorEmail)}</author>`
        : "";

/**
 * An Atom feed of `posts` with a `date` and a non-empty body, newest first
 * (SPEC §2.7). Each entry's content is the page's rendered body.
 */
export const buildFeed = ({
    posts,
    data,
    version
}: {
    posts: Array<{ page: Page; tree: Root }>;
    data: FeedData;
    version: string;
}): string => {
    const entries = posts
        .map(post => ({ ...post, date: pageDate(post.page.frontmatter.date) }))
        .filter(post => post.date && post.page.markdown.trim() !== "")
        .sort((a, b) => b.date!.localeCompare(a.date!));

    const siteUrl = new URL(data.url).href;
    const link = (href: string, rel?: string) =>
        `<link href="${escapeXml(href)}"${rel ? ` rel="${rel}"` : ""}/>`;
    // Atom requires <updated>; an empty feed falls back to the build time.
    const updated = entries[0] ? atomDate(entries[0].date!) : new Date().toISOString();

    const entryXml = entries.map(({ page, tree, date }) => {
        const url = new URL(page.url, siteUrl).href;
        return (
            `<entry>${textElement("title", page.frontmatter.title)}${link(url)}` +
            `<updated>${atomDate(date!)}</updated><id>${escapeXml(url)}</id>` +
            `<content type="html">${escapeXml(feedHtml(tree, siteUrl))}</content></entry>`
        );
    });

    return (
        `${XML_DECLARATION}<feed xmlns="http://www.w3.org/2005/Atom">` +
        textElement("title", data.title) +
        `<generator uri="https://jsssg.org/" version="${escapeXml(version)}">JS.SSG</generator>` +
        textElement("subtitle", data.summary) +
        link(new URL("/feed.xml", siteUrl).href, "self") +
        link(siteUrl) +
        `<updated>${updated}</updated><id>${escapeXml(siteUrl)}</id>` +
        authorElement(data) +
        entryXml.join("") +
        "</feed>\n"
    );
};
