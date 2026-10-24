import path from "node:path";
import { transformSync, type Loader } from "esbuild";

const LOADERS: Record<string, Loader> = {
    ".jsx": "jsx",
    ".tsx": "tsx",
    ".ts": "ts"
};

export const isTransformable = (filePath: string): boolean =>
    path.extname(filePath) in LOADERS;

export const transformSource = (source: string, filePath: string): string => {
    const loader = LOADERS[path.extname(filePath)];
    if (!loader) throw new Error(`jsssg can't transform ${filePath}`);
    return transformSync(source, {
        loader,
        format: "esm",
        target: "node24",
        jsx: "automatic",
        jsxImportSource: "preact",
        sourcemap: "inline",
        sourcefile: filePath
    }).code;
};
