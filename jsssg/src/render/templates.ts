import path from "node:path";
import type { ComponentType } from "preact";

import { listFiles } from "../content/scan.ts";
import { importSiteModule } from "../loader/index.ts";
import type { PageProps } from "../types.ts";

export type Template = ComponentType<PageProps>;
export type Templates = Map<string, Template>;

const TEMPLATE_EXTENSIONS = new Set([".jsx", ".tsx"]);

/**
 * Every `.jsx`/`.tsx` file under the templates dir is a template keyed by its
 * basename, unless the file or a folder above it starts with `_`. Duplicate
 * names are an error.
 */
export const findTemplateFiles = async (
    templatesDir: string
): Promise<Map<string, string>> => {
    const files = (await listFiles(templatesDir))
        .filter(file => TEMPLATE_EXTENSIONS.has(path.extname(file)))
        .filter(file => !file.split("/").some(segment => segment.startsWith("_")));

    const byName = new Map<string, string[]>();
    for (const file of files) {
        const name = path.basename(file, path.extname(file));
        byName.set(name, [...(byName.get(name) ?? []), file]);
    }

    const duplicates = [...byName].filter(([, paths]) => paths.length > 1);
    if (duplicates.length) {
        const details = duplicates
            .map(([name, paths]) => `  ${name}: ${paths.join(", ")}`)
            .join("\n");
        throw new Error(`Duplicate template names:\n${details}`);
    }

    return new Map(
        [...byName].map(([name, [file]]) => [name, path.join(templatesDir, file!)])
    );
};

export const loadTemplates = async (
    templatesDir: string,
    generation: number
): Promise<Templates> => {
    const files = await findTemplateFiles(templatesDir);
    const results = await Promise.allSettled(
        [...files].map(async ([name, file]) => {
            const module = await importSiteModule(file, generation);
            if (typeof module.default !== "function") {
                throw new Error(
                    `${file}: a template must default-export a component. ` +
                        `If this file isn't a template, prefix its name (or a folder above it) with "_".`
                );
            }
            return [name, module.default as Template] as const;
        })
    );

    const failures = results.flatMap(result =>
        result.status === "rejected" ? [result.reason as Error] : []
    );
    if (failures.length) {
        throw new AggregateError(failures, `${failures.length} template(s) failed to load`);
    }

    return new Map(
        results.flatMap(result => (result.status === "fulfilled" ? [result.value] : []))
    );
};
