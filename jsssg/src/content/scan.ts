import { readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Lists files under `root` as sorted posix paths relative to it. Files
 * without an extension (`.DS_Store`, etc.) are skipped unless `everything` is
 * set. `ignore` is a path relative to `root`; everything inside it is skipped,
 * matched by whole path segments.
 */
export const listFiles = async (
    root: string,
    ignore?: string,
    { everything = false }: { everything?: boolean } = {}
): Promise<string[]> => {
    let entries;
    try {
        entries = await readdir(root, { recursive: true, withFileTypes: true });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw error;
    }

    const ignored = ignore ? toPosix(path.normalize(ignore)).replace(/\/+$/, "") : null;
    return entries
        .filter(entry => entry.isFile())
        .map(entry => toPosix(path.relative(root, path.join(entry.parentPath, entry.name))))
        .filter(file => everything || path.extname(file) !== "")
        .filter(file => !ignored || (file !== ignored && !file.startsWith(`${ignored}/`)))
        .sort(bySegments);
};

// Folder-by-folder order, as a depth-first walk would visit them: `posts/a.md`
// comes before `posts.md`.
const bySegments = (a: string, b: string): number => {
    const left = a.split("/");
    const right = b.split("/");
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
        if (left[index] !== right[index]) return left[index]! < right[index]! ? -1 : 1;
    }
    return left.length - right.length;
};

const toPosix = (value: string) => value.split(path.sep).join("/");
