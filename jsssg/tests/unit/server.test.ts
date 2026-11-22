import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { contentType, serve, type DevServer } from "../../src/server/index.ts";
import { makeSite, writeFiles } from "../support/node-script.ts";

describe("dev server", () => {
    let server: DevServer;
    const get = (path: string, init?: RequestInit) =>
        fetch(new URL(path, server.url), { redirect: "manual", ...init });

    beforeAll(async () => {
        const dir = makeSite();
        await writeFiles(dir, {
            "index.html": "<h1>Home</h1>",
            "about/index.html": "<h1>About</h1>",
            "empty/.keep": "",
            "app.css": "body{}",
            "feed.xml": "<rss/>",
            "my page.html": "spaces",
            "font.woff2": "binary"
        });
        server = await serve({ dir, port: 0 });
    });
    afterAll(() => server.close());

    it("serves files with content types and no caching", async () => {
        const res = await get("/app.css");
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toBe("text/css; charset=utf-8");
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(await res.text()).toBe("body{}");
        expect((await get("/feed.xml")).headers.get("content-type")).toBe("application/xml; charset=utf-8");
    });

    it("resolves directories to index.html", async () => {
        expect(await (await get("/")).text()).toBe("<h1>Home</h1>");
        expect(await (await get("/about/")).text()).toBe("<h1>About</h1>");
        expect(await (await get("/about/?q=1")).text()).toBe("<h1>About</h1>");
    });

    it("redirects directories without a trailing slash", async () => {
        const res = await get("/about?q=1");
        expect(res.status).toBe(301);
        expect(res.headers.get("location")).toBe("/about/?q=1");
    });

    it("decodes paths", async () => {
        expect(await (await get("/my%20page.html")).text()).toBe("spaces");
    });

    it("returns 404 for missing files and index-less directories", async () => {
        expect((await get("/nope.html")).status).toBe(404);
        expect((await get("/empty/")).status).toBe(404);
    });

    it("refuses paths outside the output dir", async () => {
        // Encoded dots are normalized as `..` segments by URL parsing, so
        // they stay inside the dir; encoded slashes survive until decoding.
        expect((await get("/%2e%2e/%2e%2e/etc/passwd")).status).toBe(404);
        expect((await get("/..%2f..%2f..%2fetc%2fpasswd")).status).toBe(400);
        expect((await get("/%E0%A4%A")).status).toBe(400);
    });

    it("answers HEAD without a body and rejects other methods", async () => {
        const head = await get("/app.css", { method: "HEAD" });
        expect(head.status).toBe(200);
        expect(head.headers.get("content-length")).toBe("6");
        expect(await head.text()).toBe("");
        expect((await get("/", { method: "POST" })).status).toBe(405);
    });

    it("serves a site's 404.html when present", async () => {
        const dir = makeSite();
        await writeFiles(dir, { "404.html": "<h1>Lost</h1>" });
        const other = await serve({ dir, port: 0 });
        try {
            const res = await fetch(new URL("/missing/", other.url));
            expect(res.status).toBe(404);
            expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
            expect(await res.text()).toBe("<h1>Lost</h1>");
        } finally {
            await other.close();
        }
    });

    it("moves up to the next free port when the port is taken", async () => {
        const next = await serve({ dir: makeSite(), port: server.port });
        try {
            expect(next.port).toBeGreaterThan(server.port);
            expect(next.port).toBeLessThan(server.port + 20);
            expect((await fetch(next.url)).status).toBe(404);
        } finally {
            await next.close();
        }
    });

    it("gives up after the allowed attempts", async () => {
        await expect(serve({ dir: makeSite(), port: server.port, attempts: 1 })).rejects.toThrow(
            `Port ${server.port} is already in use`
        );
        const second = await serve({ dir: makeSite(), port: server.port + 1 });
        try {
            if (second.port === server.port + 1) {
                await expect(serve({ dir: makeSite(), port: server.port, attempts: 2 })).rejects.toThrow(
                    `Ports ${server.port}–${server.port + 1} are all in use`
                );
            }
        } finally {
            await second.close();
        }
    });

    it("falls back to octet-stream for unknown types", () => {
        expect(contentType("favicon.icns")).toBe("application/octet-stream");
        expect(contentType("font.WOFF2")).toBe("font/woff2");
    });
});
