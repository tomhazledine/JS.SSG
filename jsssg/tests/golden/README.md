# Golden fixtures

`docs/` and `example/` are the output of building the reference sites with the published **jsssg@0.1.15** (identical to this repo's v1 source at `8320f8a`). v2 output is diffed against them; see SPEC.md §7.

Fixtures are stored raw. Insignificant differences are removed at compare time by `diff.mjs`, so changing the normalization never means regenerating a fixture. Regenerating fixtures requires sign-off (SPEC.md §8).

## Capturing

v1 needs `react` resolvable from the site to load `.jsx` templates. Without it, v1 silently falls back to its default layout. `capture-v1.sh` refuses to capture if v1 reports template or MDX component errors.

```sh
# one-off v1 install, outside the repo
mkdir -p /path/to/v1 && cd /path/to/v1
echo '{"private":true,"type":"module"}' > package.json
npm install jsssg@0.1.15 moment@2 react@18.2.0 react-dom@18.2.0

# from the repo root
jsssg/tests/golden/capture-v1.sh docs    jsssg/tests/golden/docs    /path/to/v1/node_modules
jsssg/tests/golden/capture-v1.sh example jsssg/tests/golden/example /path/to/v1/node_modules
```

tomhazledine.com's baseline lives outside this repo, gitignored in the site repo, and uses the site's own `node_modules`:

```sh
jsssg/tests/golden/capture-v1.sh ../tomhazledine_jsssg ../tomhazledine_jsssg/.v1-golden ../tomhazledine_jsssg/node_modules --images
```

## Accepted differences

`pnpm test:golden` builds both reference sites and compares them with these fixtures, using `accepted.json`:

- **`pending`**: path globs owned by a later task. They're skipped entirely and removed as each task lands.
- **`accepted`**: files allowed to differ, each with a reason. The default is a `sha256` of the file's accepted v2 output, so any further change fails. `masks` (regexes blanked on both sides) are for volatile values such as the jsssg version. With `--pin`, an entry is pinned by hash *and* masked first: for files that differ from v1 and also contain a volatile value.

An acceptance that no longer differs fails as stale. Record one with:

```sh
node jsssg/tests/golden/accept.mjs <site> <actual-dir> <file> "<reason>" [--mask=regex] [--pin]
```

Accepting a difference is a sign-off decision, like regenerating a fixture.

## Comparing

```sh
node jsssg/tests/golden/diff.mjs <expected-dir> <actual-dir> [--exists-only=glob,...] [--ignore=glob,...] [--json]
```

`compareDirs` is also exported for the test suite. Comparison by file type:

| Type | Compared as |
|------|-------------|
| `.html`, `.xml`, `.svg` | Whitespace collapsed (except inside `<pre>`/`<textarea>`), comments dropped, attributes sorted, `attr=""` ≡ `attr`, `style` declarations trimmed (`a: b;` ≡ `a:b`), entities decoded everywhere, including inside `<pre>` (except `&lt;` and `&amp;`) |
| `.json` | Parsed, keys sorted |
| `.css` | Exact after trim |
| `.png`, `.jpg`, `.gif` | Format + pixel dimensions (encoder versions change bytes) |
| everything else | sha256 |

Known nondeterminism:

- **tomhazledine.com:** `tomhazledine.app.css` uses Sass `random()`, so compare it with `--exists-only=tomhazledine.app.css`.
- **example:** `mdx-post/` renders `new Date().getFullYear()`, so it changes every January (captured as 2026).

Both reference sites are byte-for-byte deterministic across v1 builds.

Known v1 quirk baked into the fixtures: `example/post-without-a-layout/` renders v1's built-in fallback template because `example` has no `Main` template.
