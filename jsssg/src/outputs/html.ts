import type { Element, Root, RootContent } from "hast";
import { fromHtml } from "hast-util-from-html";
import { toHtml } from "hast-util-to-html";
import { toText } from "hast-util-to-text";

export const parseFragment = (html: string): Root => fromHtml(html, { fragment: true });

const URL_PROPERTIES = ["href", "src"] as const;

const isRootRelative = (value: unknown): value is string =>
    typeof value === "string" && value.startsWith("/") && !value.startsWith("//");

/**
 * HTML for a feed reader: root-relative `href`/`src` made absolute, and
 * `<svg>` removed (readers mangle inline SVG).
 */
export const feedHtml = (tree: Root, siteUrl: string): string => {
    const visit = (nodes: RootContent[]): RootContent[] =>
        nodes.flatMap((node): RootContent[] => {
            if (node.type !== "element") return [node];
            if (node.tagName === "svg") return [];
            const element: Element = { ...node, properties: { ...node.properties } };
            for (const name of URL_PROPERTIES) {
                const value = element.properties[name];
                if (isRootRelative(value)) element.properties[name] = new URL(value, siteUrl).href;
            }
            element.children = visit(node.children) as Element["children"];
            return [element];
        });
    return toHtml({ ...tree, children: visit(tree.children) });
};

/** The page's text as a browser would show it: a break between block elements. */
export const plainText = (tree: Root): string => toText(tree);
