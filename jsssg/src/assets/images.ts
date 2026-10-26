import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { optimize } from "svgo";

import { listFiles } from "../content/scan.ts";

const RESIZABLE = new Set([".jpg", ".png"]);
const PASS_THROUGH = new Set([".gif", ".ico", ".icns"]);

const write = async (target: string, data: string | Buffer) => {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
};

const sizedPath = (target: string, size: number) => {
    const { dir, name, ext } = path.parse(target);
    return path.join(dir, `${name}-${size}${ext}`);
};

/**
 * v1's `--images` step: writes the images dir to `<out>/images`. jpg/png are
 * copied plus one resized copy per width (`photo-600.jpg`); svg is optimised
 * with svgo; gif/ico/icns are copied; anything else is skipped with a warning.
 */
export const processImages = async ({
    imagesDir,
    outDir,
    sizes
}: {
    imagesDir: string;
    outDir: string;
    sizes: number[];
}): Promise<{ written: number; warnings: string[] }> => {
    const files = await listFiles(imagesDir);
    const warnings: string[] = [];
    const results = await Promise.allSettled(
        files.map(async file => {
            const source = path.join(imagesDir, file);
            const target = path.join(outDir, "images", file);
            const extension = path.extname(file).toLowerCase();

            if (RESIZABLE.has(extension)) {
                await mkdir(path.dirname(target), { recursive: true });
                await copyFile(source, target);
                const resized = await Promise.all(
                    sizes.map(size => sharp(source).resize(size).toBuffer())
                );
                await Promise.all(resized.map((data, index) => write(sizedPath(target, sizes[index]!), data)));
                return 1 + sizes.length;
            }
            if (extension === ".svg") {
                const { data } = optimize(await readFile(source, "utf8"), { path: source, multipass: true });
                await write(target, data);
                return 1;
            }
            if (PASS_THROUGH.has(extension)) {
                await mkdir(path.dirname(target), { recursive: true });
                await copyFile(source, target);
                return 1;
            }
            warnings.push(`${source}: unsupported image format "${extension}", skipped`);
            return 0;
        })
    );

    const failures = results.flatMap((result, index) =>
        result.status === "rejected"
            ? [new Error(`${path.join(imagesDir, files[index]!)}: ${(result.reason as Error).message}`, { cause: result.reason })]
            : []
    );
    if (failures.length) {
        throw new AggregateError(failures, `Image processing failed: ${failures.length} error(s)`);
    }
    const written = results.reduce((total, result) => total + (result.status === "fulfilled" ? result.value : 0), 0);
    return { written, warnings };
};
