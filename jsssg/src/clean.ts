import { readdir, rm } from "node:fs/promises";
import path from "node:path";

const isInside = (dir: string, parent: string) => {
    const relative = path.relative(parent, dir);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
};

/**
 * Empties `outDir` (for `--clean`), keeping the top-level entries named in
 * `keep`. Refuses if `outDir` contains any of `protect` (e.g. `out: "."`
 * would otherwise delete the site).
 */
export const cleanOutput = async (
    outDir: string,
    { protect, keep = [] }: { protect: string[]; keep?: string[] }
): Promise<void> => {
    const clash = protect.find(dir => isInside(dir, outDir));
    if (clash) throw new Error(`Refusing to clean ${outDir}: it contains ${clash}`);

    let entries: string[];
    try {
        entries = await readdir(outDir);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
    }
    await Promise.all(
        entries
            .filter(entry => !keep.includes(entry))
            .map(entry => rm(path.join(outDir, entry), { recursive: true, force: true }))
    );
};
