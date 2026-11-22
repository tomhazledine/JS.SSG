import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

// Dev-only static server (SPEC §3 "Watch & serve"): serves the output dir,
// resolves directories to index.html, and never caches.

const TEXT = "; charset=utf-8";
const CONTENT_TYPES: Record<string, string> = {
    ".html": `text/html${TEXT}`,
    ".css": `text/css${TEXT}`,
    ".js": `text/javascript${TEXT}`,
    ".mjs": `text/javascript${TEXT}`,
    ".json": `application/json${TEXT}`,
    ".map": `application/json${TEXT}`,
    ".xml": `application/xml${TEXT}`,
    ".txt": `text/plain${TEXT}`,
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".pdf": "application/pdf",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".wasm": "application/wasm"
};

export const contentType = (file: string): string =>
    CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";

const isFile = async (file: string): Promise<boolean | "directory"> => {
    try {
        const stats = await stat(file);
        return stats.isDirectory() ? "directory" : stats.isFile();
    } catch {
        return false;
    }
};

type Resolution =
    | { kind: "file"; file: string }
    | { kind: "redirect"; location: string }
    | { kind: "not-found" }
    | { kind: "bad-request" };

/** Maps a request path onto a file in `dir`, refusing anything outside it. */
export const resolveRequest = async (dir: string, url: string): Promise<Resolution> => {
    const { pathname, search } = new URL(url, "http://localhost");
    let decoded: string;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        return { kind: "bad-request" };
    }
    if (decoded.includes("\0")) return { kind: "bad-request" };

    const file = path.join(dir, decoded);
    if (file !== dir && !file.startsWith(dir + path.sep)) return { kind: "bad-request" };

    const found = await isFile(file);
    if (found === "directory") {
        // Relative links in an index page need the trailing slash.
        if (!pathname.endsWith("/")) return { kind: "redirect", location: `${pathname}/${search}` };
        const index = path.join(file, "index.html");
        return (await isFile(index)) === true ? { kind: "file", file: index } : { kind: "not-found" };
    }
    return found ? { kind: "file", file } : { kind: "not-found" };
};

const send = (res: ServerResponse, status: number, body: string, headers = {}) => {
    res.writeHead(status, { "Content-Type": `text/plain${TEXT}`, "Cache-Control": "no-store", ...headers });
    res.end(body);
};

const handle = async (dir: string, req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return send(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
    }
    const resolved = await resolveRequest(dir, req.url ?? "/");
    if (resolved.kind === "bad-request") return send(res, 400, "Bad Request");
    if (resolved.kind === "redirect") return send(res, 301, "", { Location: resolved.location });

    let file: string;
    let status = 200;
    if (resolved.kind === "file") {
        file = resolved.file;
    } else {
        // A site's own 404 page, if it has one, as static hosts do.
        const notFound = path.join(dir, "404.html");
        if ((await isFile(notFound)) !== true) return send(res, 404, "Not Found");
        file = notFound;
        status = 404;
    }

    const { size } = await stat(file);
    res.writeHead(status, {
        "Content-Type": contentType(file),
        "Content-Length": size,
        "Cache-Control": "no-store"
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
};

export type DevServer = { url: string; port: number; close: () => Promise<void> };

const listen = (server: Server, port: number) =>
    new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, () => {
            server.off("error", reject);
            resolve();
        });
    });

/**
 * Serves `dir` on `port` (0 picks a free port). If the port is taken, tries
 * the next `attempts - 1` ports up. Resolves once listening.
 */
export const serve = async ({
    dir,
    port,
    attempts = 20
}: {
    dir: string;
    port: number;
    attempts?: number;
}): Promise<DevServer> => {
    const root = path.resolve(dir);
    const server = createServer((req, res) => {
        handle(root, req, res).catch(() => {
            if (!res.headersSent) send(res, 500, "Internal Server Error");
            else res.destroy();
        });
    });
    const last = port === 0 ? 0 : Math.min(port + attempts - 1, 65535);
    for (let candidate = port; ; candidate++) {
        try {
            await listen(server, candidate);
            break;
        } catch (error) {
            const inUse = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
            if (!inUse || candidate >= last) {
                throw inUse
                    ? new Error(
                          port === last
                              ? `Port ${port} is already in use`
                              : `Ports ${port}–${last} are all in use; pick another with --port=N`
                      )
                    : error;
            }
        }
    }
    const actual = (server.address() as AddressInfo).port;
    return {
        url: `http://localhost:${actual}/`,
        port: actual,
        close: () =>
            new Promise((resolve, reject) => {
                server.closeAllConnections();
                server.close(error => (error ? reject(error) : resolve()));
            })
    };
};
