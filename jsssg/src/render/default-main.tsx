import type { PageProps } from "../types.ts";

/** Used when a site has neither the requested layout nor a `Main` template. */
const DefaultMain = ({ content }: PageProps) => (
    <html lang="en">
        <body
            dangerouslySetInnerHTML={{
                __html: `<h1>The default fallback template</h1>${content}`
            }}
        />
    </html>
);

export default DefaultMain;
