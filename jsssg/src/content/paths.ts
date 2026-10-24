import path from "node:path/posix";

/**
 * Maps a content file to its URL and output path (relative to the output
 * dir). `posts/foo.md` → `/posts/foo/` at `posts/foo/index.html`; `index` files
 * collapse into their directory. A `permalink` with an extension is a literal
 * output path; without one it gets an `index.html`.
 */
export const buildPagePaths = (
    sourcePath: string,
    permalink?: unknown
): { url: string; outputPath: string } => {
    const outputPath = stripLeadingSlash(
        permalink === undefined || permalink === null || permalink === ""
            ? pathFromSource(sourcePath)
            : pathFromPermalink(String(permalink))
    );

    if (outputPath.startsWith("../") || outputPath === "..") {
        throw new Error(
            `${sourcePath}: permalink resolves outside the output directory`
        );
    }

    const isIndex = path.basename(outputPath) === "index.html";
    const url = isIndex
        ? path.join("/", path.dirname(outputPath), "/")
        : path.join("/", outputPath);

    return { url, outputPath };
};

const stripLeadingSlash = (value: string) => path.normalize(value).replace(/^\/+/, "");

const pathFromSource = (sourcePath: string) => {
    const dir = path.dirname(sourcePath);
    const name = path.basename(sourcePath, path.extname(sourcePath));
    return name === "index"
        ? path.join(dir, "index.html")
        : path.join(dir, name, "index.html");
};

const pathFromPermalink = (permalink: string) => {
    if (path.extname(permalink)) return permalink;
    const trimmed = permalink.replace(/\/+$/, "");
    return path.basename(trimmed) === "index"
        ? path.join(path.dirname(trimmed), "index.html")
        : path.join(trimmed, "index.html");
};
