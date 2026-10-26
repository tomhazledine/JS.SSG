export const BUILD_URL = new URL("../../dist/build.js", import.meta.url).href;

/**
 * A child-process script that runs `build()` on `root` and prints the
 * result, or the flattened error messages, as JSON. Site code can report
 * extra data by setting `globalThis.__testProbe`.
 */
export const buildScript = (root: string, config: unknown = {}, options: Record<string, unknown> = {}) => `
    const { build } = await import(${JSON.stringify(BUILD_URL)});
    const flatten = error => error instanceof AggregateError
        ? [error.message, ...error.errors.flatMap(flatten)]
        : [error.message];
    try {
        const result = await build({ ...${JSON.stringify(options)}, root: ${JSON.stringify(root)}, config: ${JSON.stringify(config)} });
        console.log(JSON.stringify({ ok: true, result, probe: globalThis.__testProbe }));
    } catch (error) {
        console.log(JSON.stringify({ ok: false, errors: flatten(error), probe: globalThis.__testProbe }));
    }
`;
