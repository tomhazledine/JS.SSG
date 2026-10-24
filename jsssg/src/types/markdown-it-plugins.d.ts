declare module "markdown-it-deflist" {
    import type { PluginSimple } from "markdown-it";
    const plugin: PluginSimple;
    export default plugin;
}

declare module "markdown-it-footnote" {
    import type { PluginSimple } from "markdown-it";
    const plugin: PluginSimple;
    export default plugin;
}

declare module "markdown-it-implicit-figures" {
    import type { PluginWithOptions } from "markdown-it";
    const plugin: PluginWithOptions<{
        figcaption?: boolean | "title" | "alt";
        copyAttrs?: string | boolean;
        [option: string]: unknown;
    }>;
    export default plugin;
}
