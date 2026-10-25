#!/usr/bin/env node
// Compare a site build against a golden fixture, ignoring differences that
// don't change what a browser or feed reader sees.
//
// usage: diff.mjs <expected-dir> <actual-dir> [--exists-only=glob,...] [--ignore=glob,...] [--json]

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RASTER = new Set([".png", ".jpg", ".jpeg", ".gif"]);
const RAW_TEXT_TAGS = ["pre", "textarea"];

const listFiles = async root => {
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    return entries
        .filter(entry => entry.isFile())
        .map(entry =>
            path.relative(root, path.join(entry.parentPath, entry.name))
        )
        .map(file => file.split(path.sep).join("/"))
        .filter(file => path.basename(file) !== ".DS_Store")
        .sort();
};

const globToRegExp = glob =>
    new RegExp(
        "^" +
            glob
                .replace(/[.+^${}()|[\]\\]/g, "\\$&")
                .replace(/\*\*\/?/g, "\u0000")
                .replace(/\*/g, "[^/]*")
                .replace(/\u0000/g, ".*") +
            "$"
    );

export const matcher = globs => {
    const patterns = globs.map(globToRegExp);
    return file => patterns.some(pattern => pattern.test(file));
};

const decodeEntities = text =>
    text
        .replace(/&#x([0-9a-f]+);/gi, (match, hex) =>
            safeChar(parseInt(hex, 16), match)
        )
        .replace(/&#(\d+);/g, (match, dec) => safeChar(parseInt(dec, 10), match))
        .replace(/&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, "\u00a0");

// Keep the characters that carry markup meaning encoded, so decoding can't
// turn text into tags or entities.
const safeChar = (code, original) => {
    const char = String.fromCodePoint(code);
    return char === "<" || char === "&" ? original : char;
};

const parseAttributes = source => {
    const attributes = [];
    const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let match;
    while ((match = pattern.exec(source))) {
        const value = match[2] ?? match[3] ?? match[4] ?? "";
        attributes.push([match[1].toLowerCase(), decodeEntities(value)]);
    }
    return attributes;
};

const normalizeStyle = value =>
    value
        .split(";")
        .map(declaration => declaration.trim().replace(/\s*:\s*/, ":"))
        .filter(Boolean)
        .join(";");

const normalizeTag = tag => {
    const match = tag.match(/^<([a-zA-Z][^\s/>]*)([\s\S]*?)\/?>$/);
    if (!match) return tag;
    const name = match[1].toLowerCase();
    const attributes = parseAttributes(match[2])
        .map(([key, value]) => [key, key === "style" ? normalizeStyle(value) : value])
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) =>
            value === "" ? key : `${key}="${value.replace(/"/g, "&quot;")}"`
        );
    return `<${[name, ...attributes].join(" ")}>`;
};

const normalizeMarkupSegment = source =>
    source
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<!doctype html>/gi, "<!doctype html>")
        .replace(/<[a-zA-Z][^<>]*>/g, normalizeTag)
        .replace(/<\/([a-zA-Z][^\s>]*)\s*>/g, (_, name) => `</${name.toLowerCase()}>`)
        .split(/(<[^<>]*>)/)
        .map((part, index) => (index % 2 ? part : decodeEntities(part)))
        .join("")
        .replace(/\s+/g, " ")
        .replace(/>\s+</g, "><")
        .replace(/>\s+/g, ">")
        .replace(/\s+</g, "<")
        .trim();

// Inside <pre>, whitespace is significant but entity spelling isn't.
const decodeRawText = body =>
    body
        .split(/(<[^<>]*>)/)
        .map((part, index) => (index % 2 ? normalizeTag(part) : decodeEntities(part)))
        .join("");

export const normalizeMarkup = source => {
    const rawText = new RegExp(
        `(<(${RAW_TEXT_TAGS.join("|")})\\b[^>]*>[\\s\\S]*?<\\/\\2\\s*>)`,
        "gi"
    );
    return source
        .split(rawText)
        .filter((_, index) => index % 3 !== 2)
        .map((part, index) => {
            if (index % 2 === 0) return normalizeMarkupSegment(part);
            const open = part.match(/^<[^>]*>/)[0];
            const close = part.match(/<\/[^>]*>$/)[0];
            const body = part.slice(open.length, part.length - close.length);
            return `${normalizeTag(open)}${decodeRawText(body)}${close.toLowerCase()}`;
        })
        .join("");
};

const canonicalJson = value =>
    JSON.stringify(value, (_, inner) =>
        inner && typeof inner === "object" && !Array.isArray(inner)
            ? Object.fromEntries(
                  Object.keys(inner)
                      .sort()
                      .map(key => [key, inner[key]])
              )
            : inner
    , 2);

const pngSize = buffer =>
    buffer.toString("ascii", 1, 4) === "PNG"
        ? { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
        : null;

const gifSize = buffer =>
    buffer.toString("ascii", 0, 3) === "GIF"
        ? { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) }
        : null;

const jpegSize = buffer => {
    if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
    let offset = 2;
    while (offset < buffer.length) {
        if (buffer[offset] !== 0xff) return null;
        const marker = buffer[offset + 1];
        const isStartOfFrame =
            marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
        if (isStartOfFrame) {
            return {
                height: buffer.readUInt16BE(offset + 5),
                width: buffer.readUInt16BE(offset + 7)
            };
        }
        offset += 2 + buffer.readUInt16BE(offset + 2);
    }
    return null;
};

const rasterSignature = buffer => {
    const readers = { png: pngSize, gif: gifSize, jpeg: jpegSize };
    for (const [format, read] of Object.entries(readers)) {
        const size = read(buffer);
        if (size) return `${format} ${size.width}x${size.height}`;
    }
    return "unreadable";
};

const sha256 = buffer => createHash("sha256").update(buffer).digest("hex");

const firstDifference = (expected, actual) => {
    let index = 0;
    while (index < expected.length && expected[index] === actual[index]) index++;
    const start = Math.max(0, index - 80);
    return {
        offset: index,
        expected: expected.slice(start, index + 120),
        actual: actual.slice(start, index + 120)
    };
};

const TEXT_NORMALIZERS = {
    ".html": normalizeMarkup,
    ".xml": normalizeMarkup,
    ".svg": normalizeMarkup,
    ".json": text => canonicalJson(JSON.parse(text)),
    ".css": text => text.trim()
};

const kindOf = file => {
    const extension = path.extname(file).toLowerCase();
    if (RASTER.has(extension)) return "dimensions";
    return extension in TEXT_NORMALIZERS ? "content" : "bytes";
};

/** The form of a file that comparisons (and accepted-diff hashes) use. */
export const comparable = (file, buffer) => {
    const extension = path.extname(file).toLowerCase();
    if (RASTER.has(extension)) return rasterSignature(buffer);
    const normalize = TEXT_NORMALIZERS[extension];
    return normalize ? normalize(buffer.toString()) : sha256(buffer);
};

const compareFile = async (file, expectedPath, actualPath) => {
    const [expected, actual] = await Promise.all([
        readFile(expectedPath),
        readFile(actualPath)
    ]);
    const [a, b] = [comparable(file, expected), comparable(file, actual)];
    if (a === b) return null;
    const kind = kindOf(file);
    if (kind === "content") return { kind, ...firstDifference(a, b) };
    if (kind === "dimensions") return { kind, expected: a, actual: b };
    return { kind };
};

export const compareDirs = async (expectedRoot, actualRoot, options = {}) => {
    const isIgnored = matcher(options.ignore ?? []);
    const isExistsOnly = matcher(options.existsOnly ?? []);
    const [expectedFiles, actualFiles] = await Promise.all([
        listFiles(expectedRoot),
        listFiles(actualRoot)
    ]);
    const expectedSet = new Set(expectedFiles.filter(file => !isIgnored(file)));
    const actualSet = new Set(actualFiles.filter(file => !isIgnored(file)));

    const missing = [...expectedSet].filter(file => !actualSet.has(file));
    const extra = [...actualSet].filter(file => !expectedSet.has(file));
    const shared = [...expectedSet].filter(
        file => actualSet.has(file) && !isExistsOnly(file)
    );

    const changed = [];
    for (const file of shared) {
        const difference = await compareFile(
            file,
            path.join(expectedRoot, file),
            path.join(actualRoot, file)
        );
        if (difference) changed.push({ file, ...difference });
    }

    return { missing, extra, changed, compared: shared.length };
};

const parseCliArgs = argv => {
    const positional = argv.filter(arg => !arg.startsWith("--"));
    const flag = name => {
        const found = argv.find(arg => arg.startsWith(`--${name}`));
        if (!found) return undefined;
        const [, value] = found.split("=");
        return value === undefined ? true : value;
    };
    const list = name => (flag(name) ? String(flag(name)).split(",") : []);
    return {
        expected: positional[0],
        actual: positional[1],
        json: flag("json") === true,
        options: { ignore: list("ignore"), existsOnly: list("exists-only") }
    };
};

const printReport = ({ missing, extra, changed, compared }) => {
    for (const file of missing) console.log(`missing  ${file}`);
    for (const file of extra) console.log(`extra    ${file}`);
    for (const { file, kind, ...detail } of changed) {
        console.log(`changed  ${file} (${kind})`);
        if (kind === "content") {
            console.log(`  at offset ${detail.offset}`);
            console.log(`  - ${detail.expected}`);
            console.log(`  + ${detail.actual}`);
        }
        if (kind === "dimensions") {
            console.log(`  - ${detail.expected}\n  + ${detail.actual}`);
        }
    }
    const total = missing.length + extra.length + changed.length;
    console.log(
        `${compared} files compared; ${missing.length} missing, ${extra.length} extra, ${changed.length} changed`
    );
    return total;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const { expected, actual, json, options } = parseCliArgs(process.argv.slice(2));
    if (!expected || !actual) {
        console.error(
            "usage: diff.mjs <expected-dir> <actual-dir> [--exists-only=glob,...] [--ignore=glob,...] [--json]"
        );
        process.exit(2);
    }
    const result = await compareDirs(expected, actual, options);
    if (json) {
        console.log(JSON.stringify(result, null, 2));
        process.exitCode = result.missing.length + result.extra.length + result.changed.length ? 1 : 0;
    } else {
        process.exitCode = printReport(result) ? 1 : 0;
    }
}
