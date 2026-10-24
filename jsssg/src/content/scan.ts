import { readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Lists files under `root` as sorted posix paths relative to it. Files
 * without an extension (`.DS_Store`, etc.) are skipped. `ignore` is a path
 * relative to `root`; everything inside it is skipped, matched by whole path
 * segments.
 */
export const listFiles = async (root: string, ignore?: string): Promise<string[]> => {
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
        .filter(file => path.extname(file) !== "")
        .filter(file => !ignored || (file !== ignored && !file.startsWith(`${ignored}/`)))
        .sort();
};

const toPosix = (value: string) => value.split(path.sep).join("/");
