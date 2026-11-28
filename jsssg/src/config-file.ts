import { access, readFile } from "node:fs/promises";
import path from "node:path";

import { importSiteModule } from "./loader/index.ts";

/** In order of preference (SPEC §2.1). */
export const CONFIG_FILES = ["jsssg.config.ts", "jsssg.config.js", "config.json"] as const;

export type LoadedConfig = {
    /** The file used, relative to the site root, or null for none. */
    file: string | null;
    config: unknown;
    warnings: string[];
};

const exists = (file: string) =>
    access(file).then(
        () => true,
        () => false
    );

/** The config files present in `root`, most preferred first. */
export const findConfigFiles = async (root: string): Promise<string[]> => {
    const present = await Promise.all(CONFIG_FILES.map(file => exists(path.join(root, file))));
    return CONFIG_FILES.filter((_, index) => present[index]);
};

const isPlainObject = (value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const readConfigFile = async (root: string, file: string): Promise<unknown> => {
    const fullPath = path.join(root, file);
    if (file.endsWith(".json")) {
        try {
            return JSON.parse(await readFile(fullPath, "utf8"));
        } catch (error) {
            throw new Error(`${fullPath}: ${(error as Error).message}`, { cause: error });
        }
    }
    const module = await importSiteModule(fullPath, 0);
    if (!isPlainObject(module.default)) {
        throw new Error(`${fullPath} must default-export the config object (export default { … })`);
    }
    return module.default;
};

/**
 * Loads the site's config file: `jsssg.config.ts`, then `jsssg.config.js`,
 * then the deprecated `config.json`. No file means the defaults.
 */
export const loadConfigFile = async (root: string): Promise<LoadedConfig> => {
    const [file, ...ignored] = await findConfigFiles(root);
    if (!file) return { file: null, config: {}, warnings: [] };

    const warnings: string[] = [];
    if (ignored.length) warnings.push(`Using ${file}; ignoring ${ignored.join(" and ")}`);
    if (file === "config.json") {
        warnings.push(
            "config.json is deprecated: move it to jsssg.config.js (export default { … }). " +
                "Netlify mistakes sites with a config.json for Hugo projects."
        );
    }
    return { file, config: await readConfigFile(root, file), warnings };
};
