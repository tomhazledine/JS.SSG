import {
    registerHooks,
    setSourceMapsSupport,
    type LoadHookSync,
    type ResolveHookSync
} from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { compileMdx, takePrecompiledMdx } from "./mdx.ts";
import { isTransformable, transformSource } from "./transform.ts";

const GENERATION_PARAM = "jsssg-generation";
const SITE_IMPORT_PARAM = "jsssg-import";
const PACKAGE_ROOT = new URL("../../", import.meta.url).href;

// Site files are the user's own modules (templates, helpers, content). Their
// dependencies in node_modules, and jsssg itself, load once per process.
const isSiteFile = (url: string): boolean =>
    url.startsWith("file:") &&
    !url.includes("/node_modules/") &&
    !url.startsWith(PACKAGE_ROOT);

const isPreact = (specifier: string): boolean =>
    specifier === "preact" || specifier.startsWith("preact/");

const resolve: ResolveHookSync = (specifier, context, nextResolve) => {
    if (specifier.includes(`${SITE_IMPORT_PARAM}=`)) {
        return { url: specifier, format: "module", shortCircuit: true };
    }

    // Templates must share jsssg's Preact instance (hooks and context break
    // across copies), and sites shouldn't need to install Preact themselves.
    if (isPreact(specifier)) {
        return nextResolve(specifier, { ...context, parentURL: import.meta.url });
    }

    const resolved = nextResolve(specifier, context);
    const generation = context.parentURL
        ? new URL(context.parentURL).searchParams.get(GENERATION_PARAM)
        : null;
    if (!generation || !isSiteFile(resolved.url)) return resolved;

    // Carry the generation down the import graph so a fresh import of a
    // template also re-evaluates every site file it imports.
    const url = new URL(resolved.url);
    url.searchParams.set(GENERATION_PARAM, generation);
    return { ...resolved, url: url.href };
};

const load: LoadHookSync = (url, context, nextLoad) => {
    const siteImport = new URL(url).searchParams.get(SITE_IMPORT_PARAM);
    if (siteImport) {
        const specifier = JSON.stringify(siteImport);
        return {
            format: "module",
            source: `import * as namespace from ${specifier}; export { namespace };`,
            shortCircuit: true
        };
    }

    if (!isSiteFile(url)) return nextLoad(url, context);
    const filePath = fileURLToPath(url);
    const isMdx = filePath.endsWith(".mdx");
    if (!isMdx && !isTransformable(filePath)) return nextLoad(url, context);

    const precompiled = isMdx ? takePrecompiledMdx(filePath) : undefined;
    if (precompiled !== undefined) return { format: "module", source: precompiled, shortCircuit: true };

    const { source } = nextLoad(url, { ...context, format: "module" });
    const compile = isMdx ? compileMdx : transformSource;
    return {
        format: "module",
        source: compile(String(source), filePath),
        shortCircuit: true
    };
};

// Module hooks are process-wide and can't be unregistered, so this flag only
// mirrors state Node already holds.
let registered = false;

export const registerLoader = (): void => {
    if (registered) return;
    registerHooks({ resolve, load });
    setSourceMapsSupport(true);
    registered = true;
};

export const importSiteModule = async (
    filePath: string,
    generation: number
): Promise<Record<string, unknown>> => {
    registerLoader();
    const url = pathToFileURL(filePath);
    url.searchParams.set(GENERATION_PARAM, String(generation));
    return import(url.href);
};

/**
 * Imports a package as the site would, resolving it from the site's own
 * dependencies rather than jsssg's (e.g. an optional `sass`). Works through a
 * virtual module that sits in the site root and re-exports the package.
 */
export const importFromSite = async (
    specifier: string,
    root: string
): Promise<Record<string, unknown>> => {
    registerLoader();
    const url = pathToFileURL(path.join(root, "__jsssg_site_import__.mjs"));
    url.searchParams.set(SITE_IMPORT_PARAM, specifier);
    const { namespace } = (await import(url.href)) as { namespace: Record<string, unknown> };
    return namespace;
};
