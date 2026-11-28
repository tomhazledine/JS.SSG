import type { Page } from "../types.ts";
import { escapeXml, pageDate, textElement, XML_DECLARATION } from "./xml.ts";

const NOT_FOUND_URL = "/404.html";

/** Every page except the 404 page and `sitemap: false` pages (SPEC §2.7). */
export const buildSitemap = (pages: Page[], siteUrl: string): string => {
    const urls = pages
        .filter(page => page.url !== NOT_FOUND_URL && page.frontmatter.sitemap !== false)
        .map(
            page =>
                `<url><loc>${escapeXml(new URL(page.url, siteUrl).href)}</loc>${textElement("lastmod", pageDate(page.frontmatter.date))}</url>`
        );
    return `${XML_DECLARATION}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>\n`;
};
