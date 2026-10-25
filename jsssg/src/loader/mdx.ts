import { compileSync } from "@mdx-js/mdx";
import type { Program } from "estree";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import { defListHastHandlers, remarkDefinitionList } from "remark-definition-list";
import remarkGfm from "remark-gfm";

import { locateFrontmatter } from "../content/frontmatter.ts";

/**
 * Blanks out frontmatter, keeping its line count so compile errors and
 * stack traces still point at the right line of the original file.
 */
const blankFrontmatter = (source: string, filePath: string): string => {
    const located = locateFrontmatter(source, filePath);
    if (!located) return source;
    const lines = source.slice(0, located.bodyStart).split("\n").length - 1;
    return "\n".repeat(lines) + source.slice(located.bodyStart);
};

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * MDX 2+ rejects HTML comments, which v1's MDX 1 accepted. Rewrites them as
 * MDX comments, leaving fenced code blocks and inline code untouched.
 */
export const convertHtmlComments = (source: string): string => {
    let output = "";
    let fence: string | null = null;
    let inComment = false;

    for (const line of source.split(/(?<=\n)/)) {
        if (!inComment) {
            const marker = line.match(FENCE)?.[1];
            if (fence) {
                if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
                output += line;
                continue;
            }
            if (marker) {
                fence = marker;
                output += line;
                continue;
            }
        }

        let index = 0;
        while (index < line.length) {
            if (inComment) {
                const end = line.indexOf("-->", index);
                const text = line.slice(index, end === -1 ? undefined : end);
                output += text.replaceAll("*/", "*\\/");
                if (end === -1) break;
                output += "*/}";
                inComment = false;
                index = end + 3;
                continue;
            }
            if (line[index] === "`") {
                const run = line.slice(index).match(/^`+/)![0];
                const close = line.indexOf(run, index + run.length);
                const end = close === -1 ? index + run.length : close + run.length;
                output += line.slice(index, end);
                index = end;
                continue;
            }
            if (line.startsWith("<!--", index)) {
                output += "{/*";
                inComment = true;
                index += 4;
                continue;
            }
            output += line[index];
            index++;
        }
    }
    return output;
};

/**
 * v1 (MDX 1) exposed `page` and `site` as bare identifiers in content. MDX 3
 * has no scope option, so declare them from props at the top of the content
 * function.
 */
const recmaPageSiteScope = () => (tree: Program) => {
    for (const node of tree.body) {
        if (
            node.type === "FunctionDeclaration" &&
            node.id?.name === "_createMdxContent"
        ) {
            node.body.body.unshift({
                type: "VariableDeclaration",
                kind: "const",
                declarations: [
                    {
                        type: "VariableDeclarator",
                        id: {
                            type: "ObjectPattern",
                            properties: ["page", "site"].map(name => ({
                                type: "Property",
                                kind: "init",
                                key: { type: "Identifier", name },
                                value: { type: "Identifier", name },
                                shorthand: true,
                                computed: false,
                                method: false
                            }))
                        },
                        init: { type: "Identifier", name: "props" }
                    }
                ]
            });
        }
    }
};

export const compileMdx = (source: string, filePath: string): string => {
    try {
        return String(
            compileSync(
                {
                    value: convertHtmlComments(blankFrontmatter(source, filePath)),
                    path: filePath
                },
                {
                    jsxImportSource: "preact",
                    // MDX 1 included GFM (tables, footnotes, strikethrough); MDX 3 doesn't.
                    remarkPlugins: [remarkGfm, remarkDefinitionList],
                    remarkRehypeOptions: { handlers: defListHastHandlers },
                    rehypePlugins: [rehypeSlug, rehypeHighlight],
                    recmaPlugins: [recmaPageSiteScope]
                }
            )
        );
    } catch (error) {
        // MDX reports positions on the error object, not in its message.
        const { line, column, reason } = error as { line?: number; column?: number; reason?: string };
        if (!line) throw error;
        throw new Error(`${filePath}:${line}:${column ?? 1}: ${reason ?? (error as Error).message}`, {
            cause: error
        });
    }
};
