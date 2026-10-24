import { parse } from "yaml";

import type { Frontmatter } from "../types.ts";

const OPENING = /^---\r?\n/;
const CLOSING = /\r?\n---\r?\n/;

/**
 * Splits a `---`-delimited YAML block from the top of a file. A file that
 * doesn't open with `---` has no frontmatter and is all body.
 */
export const parseFrontmatter = (
    source: string,
    filePath: string
): { frontmatter: Frontmatter; body: string } => {
    if (!OPENING.test(source)) return { frontmatter: {}, body: source };

    // Search from the opening line's newline, so an empty block (`---\n---\n`)
    // closes immediately.
    const searchFrom = source.indexOf("\n");
    const closing = CLOSING.exec(source.slice(searchFrom));
    if (!closing) {
        throw new Error(`Invalid frontmatter in ${filePath}: no closing "---" line`);
    }
    const yamlEnd = searchFrom + closing.index;
    const raw = source.slice(source.indexOf("\n") + 1, yamlEnd);
    const body = source.slice(yamlEnd + closing[0].length);

    let parsed: unknown;
    try {
        parsed = parse(raw);
    } catch (error) {
        throw new Error(
            `Invalid frontmatter in ${filePath}: ${(error as Error).message}`
        );
    }
    if (parsed === null || parsed === undefined) return { frontmatter: {}, body };
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(
            `Invalid frontmatter in ${filePath}: expected key/value pairs, got ${Array.isArray(parsed) ? "a list" : typeof parsed}`
        );
    }
    return { frontmatter: parsed as Frontmatter, body };
};
