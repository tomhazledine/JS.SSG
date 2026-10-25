#!/usr/bin/env node
// Record an accepted golden difference: pins the file's current v2 output.
//
// usage: accept.mjs <site> <actual-dir> <file> "<reason>" [--mask=regex]
//
// With --mask, the regex is blanked on both sides instead of pinning a hash,
// for values expected to change (e.g. the jsssg version).

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { comparable } from "./diff.mjs";

const MANIFEST = new URL("./accepted.json", import.meta.url);

const [site, actualDir, file, reason] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const mask = process.argv.find(a => a.startsWith("--mask="))?.slice("--mask=".length);
if (!site || !actualDir || !file || !reason) {
    console.error('usage: accept.mjs <site> <actual-dir> <file> "<reason>" [--mask=regex]');
    process.exit(2);
}

const manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
const entry = { reason };
if (mask) {
    entry.masks = [mask];
} else {
    const actual = await readFile(path.join(actualDir, file));
    entry.sha256 = createHash("sha256").update(comparable(file, actual)).digest("hex");
}
manifest[site] ??= { pending: {}, accepted: {} };
manifest[site].accepted[file] = entry;
await writeFile(MANIFEST, JSON.stringify(manifest, null, 4) + "\n");
console.log(`accepted ${site}/${file}`);
