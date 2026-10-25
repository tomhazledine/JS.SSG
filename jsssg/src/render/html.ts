import type { VNode } from "preact";
import { renderToString } from "preact-render-to-string";

/**
 * The single path from a Preact tree to HTML for every page body and layout.
 * Render-time features (islands, `<Image>` derivatives) hook in here by
 * wrapping the tree in a context provider.
 */
export const renderToHtml = (tree: VNode): string => renderToString(tree);
