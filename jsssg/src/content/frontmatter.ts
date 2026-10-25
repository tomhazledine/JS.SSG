import { parse } from "yaml";

import type { Frontmatter } from "../types.ts";

const OPENING = /^---\r?\n/;
const CLOSING = /\r?\n---\r?\n/;

/**
 * Finds a `---`-delimited block at the top of a file: the raw YAML and the
 * index where the body starts. `null` when the file doesn't open with `---`.
 */
export const locateFrontmatter = (
    source: string,
    filePath: string
): { raw: string; bodyStart: number } | null => {
    if (!OPENING.test(source)) return null;

    // Search from the opening line's newline, so an empty block (`---\n---\n`)
    // closes immediately.
    const searchFrom = source.indexOf("\n");
    const closing = CLOSING.exec(source.slice(searchFrom));
    if (!closing) {
        throw new Error(`Invalid frontmatter in ${filePath}: no closing "---" line`);
    }
    const yamlEnd = searchFrom + closing.index;
    return {
        raw: source.slice(searchFrom + 1, yamlEnd),
        bodyStart: yamlEnd + closing[0].length
    };
};

/**
 * Splits YAML frontmatter from the body. A file that doesn't open with `---`
 * has no frontmatter and is all body.
 */
export const parseFrontmatter = (
    source: string,
    filePath: string
): { frontmatter: Frontmatter; body: string } => {
    const located = locateFrontmatter(source, filePath);
    if (!located) return { frontmatter: {}, body: source };
    const { raw, bodyStart } = located;
    const body = source.slice(bodyStart);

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
