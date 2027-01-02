# SPEC: jsssg v2

A ground-up rewrite of JS.SSG: a lean, opinionated static site generator. Markdown/MDX content in, static HTML out, JSX as the templating language. This spec is the contract for the rewrite; deviations require explicit sign-off.

## 1. Objective

Rebuild `jsssg` as a modern, reliable, pure-ESM TypeScript package while keeping existing sites' **content** working unchanged. Target user: the maintainer's existing blogs (running v1 for years) plus new sites; the `docs` and `example` workspaces are the reference consumers.

Priority order:

1. Ship lean static HTML sites — zero hosting/server complexity, zero client JS by default
2. Markdown-based content
3. JSX templates (Preact-rendered; JSX is the core "opinion", React is not required)
4. MDX: JSX components inside content, rendered to static HTML at build time
5. ESM everywhere — no CJS anywhere in source or published artifacts

Stretch (phase 2, must not be architecturally precluded):

- Islands-style optional interactivity for individual components (Preact hydration)
- Happy-path image handling (`<Image>` component that registers derivatives during render)
- Happy-path search via Pagefind (opt-in; the v1 JSON index remains the default)

## 2. Compatibility contract

### 2.1 Frozen: the content contract

**Inputs are frozen; output is not** (amended 2026-11-28, signed off by the maintainer). Existing sites' content files, frontmatter, URLs, config keys and template props must keep working unedited, except where §2.2/§2.3 say otherwise. Output HTML, XML and JSON are *not* frozen byte for byte: they must be valid and correct, and are otherwise whatever jsssg's tools produce by default (remark/rehype, Preact, esbuild). v1's output is a diff report that shows what changed (§7), not a target to reproduce. Copying a v1 output quirk, or reshaping a tool's default output to match v1, needs a reason beyond parity.

Specifically:

**Files & frontmatter.** `.md` and `.mdx` files with `---`-delimited YAML frontmatter. Honored keys and semantics (unchanged from v1): `layout`, `permalink`, `date` (`YYYY-MM-DD` string), `title`, collection keys (default `categories`, `tags`; string or array), `excludeFromCollections`, `hideFromSearch`. Files in the ignore directory (default `drafts/`) are skipped. Non-markdown files in the content dir are copied to the output verbatim.

**URLs & output paths.** `content/foo/bar.md` → `build/foo/bar/index.html` with URL `/foo/bar/`. `index.md` collapses (`/index/` → `/`). `permalink` frontmatter overrides: with a file extension it is the literal output path; without, it becomes `permalink/index.html`.

**Config shape.** All v1 keys with the same defaults: `appName`, `in` ("content"), `out` ("build"), `templates` ("templates"), `images` ("images"), `public` ("public"), `styles` (false), `ignore` ("drafts"), `collections` (["categories","tags"]), `search` (true), `searchFields` (["title"]), `rss` (true), `sitemap` (true), `data` ({url: localhost}). User config deep-merges over defaults. v2 adds optional keys: `cssTarget` and `transformStyles` for stylesheets (§2.5), `markdown` for Markdown plugins (§2.6), and `imageSizes` (default `[600, 400, 200, 160, 100]`) for `--images`.

**Config file resolution** (new names, old fallback): `jsssg.config.ts` → `jsssg.config.js` (ESM default export) → `config.json` (works, but logs a deprecation notice suggesting `jsssg.config.js`: `config.json` makes Netlify mislabel projects as Hugo). If more than one exists, the first wins and a warning names the ignored files. There is no `jsssg.config.json` (amended 2026-11-28): turning JSON into `export default {…}` is trivial, and one fewer name means one fewer resolution rule.

**The `site` object in templates and MDX.** `config.data` spread at the top level, plus `allPages` (every page), `pages` (standalone pages: those with `excludeFromCollections: true` — the about/contact/homepage kind), `posts` (everything else: the dated, collection-member content), `collections.keys` and `collections.pages` (grouped by collection key, sorted by `date` descending). Note the deliberate double duty of `excludeFromCollections`: it both excludes a page from collection groups/RSS *and* classifies it as a standalone "page" rather than a "post". A dedicated classifier key was considered and rejected — it would change frozen frontmatter semantics. v2 instead documents this clearly in the exported `Site` type and the docs site.

**Output artifacts.** `feed.xml` (Atom), `sitemap.xml` and `search-data.json` (same shape: selected frontmatter fields + `url` + `content` as an array of ≤240-char sentence strings), redesigned in §2.7; public files copied verbatim; entry stylesheets compiled to `{appName.}name.css` (files starting with `_` skipped). Stylesheet *processing* changes in v2: see §2.5.

**Markdown rendering.** `.md` and `.mdx` go through one remark/rehype pipeline (§2.6). v1 used markdown-it for `.md` and MDX 1 for `.mdx`; the `.md` output changes this causes are listed in §2.6.

**MDX bare identifiers.** v1 exposed `page` and `site` as bare identifiers inside MDX content (`{page.title}`). MDX v3 has no scope option; v2 must preserve this by injecting a `const { page, site } = props` prologue during compilation. Existing `.mdx` content must not need edits.

**MDX 1 → 3 compatibility.** v1 used MDX 1. HTML comments (`<!-- -->`, invalid in MDX 2+) are rewritten to MDX comments before compiling, outside code; like MDX 1, they don't appear in the output. Braces in prose follow MDX 3 (§2.3.11).

**CLI flags.** `--serve`, `--watch`, `--port=N` (default 8080), `--verbose`, `--clean`, `--images` all keep working. `--images` keeps its v1 behavior (process the images dir into `<out>/images`; jpg/png copied plus one `name-{width}` copy per `imageSizes` entry, svg optimized with svgo, icns/ico/gif copied; svgo 4's output differs slightly from v1's svgo 3: legacy `enable-background`/`version` attributes dropped) until the `<Image>` component supersedes it.

### 2.2 Breaking: the template contract (migration guide required)

- **Templates are keyed by filename**: `templates/Article.jsx` is layout `Article`, wherever it sits under the templates dir. The component is the **default export**. (v1 already keyed `.jsx` templates by filename; only vanilla `.js` templates were keyed by function name.)
- **Which files are templates**: under the templates dir (recursively), every `.jsx`/`.tsx` file is a template unless its filename or any parent folder (relative to the templates dir) starts with `_`. `.js`/`.ts` files are never templates — they are plain modules templates can import (utils, data, constants). `_`-prefixed `.jsx`/`.tsx` files are likewise plain modules (e.g. `_formatDate.tsx`, `_utils/Thing.jsx`), mirroring the SCSS-partial convention. A template without a default-exported component fails the build with a message suggesting the `_` prefix. Two templates with the same basename fail the build, listing both paths (v1 let the last one win silently).
- **Template imports use real specifiers**: v1 wrote transpiled temp `.js` files beside each `.jsx`, so templates imported siblings as `./Main.js`. v2 writes no temp files; imports must name the real file (`./Main.jsx`). No resolver fallback.
- **Runtime exports**: v1's package entry exported `markdown`, `mdx`, `version` (and leaked `args`/`config`). `markdown` is documented in the docs site ("Templates" page) and `version` is used by the docs templates; both stay. `markdown(source: string): string` renders with the same pipeline as `.md` content (§2.6). `mdx`, `args`, and `config` are dropped (undocumented, unused by any reference site). The package entry is side-effect-free and separate from the CLI bin.
- **One template type**: `.jsx` or `.tsx` Preact components. The v1 vanilla `.js` string-template type is dropped (a JSX component can still emit raw HTML via `dangerouslySetInnerHTML` where needed).
- Props stay `{ content, page, site }` where `page` = frontmatter + `url` + `pagination` (same pagination shape: `all` plus per-collection `{ next, prev }`).
- Layout resolution unchanged: frontmatter `layout` → template named `Main` → built-in default. `RSS` and `Sitemap` templates no longer override the feed and sitemap (§2.7); none of the known sites did.
- MDX component resolution: all templates are auto-provided as components (v1 behavior), **and** `.mdx` files may use real ESM `import` statements.
- Preact conventions apply in templates (`className` etc. per Preact's JSX types; Preact also accepts `class`).
- **MDX component children are parsed Markdown, not raw text.** MDX 1 passed the text inside `<Callout>…</Callout>` as a raw string, so components ran `markdown(children)`. MDX 3 parses it first and passes elements. Components should render `children` directly, and only call `markdown()` when `typeof children === "string"` (expression children like `{'…'}` are still strings).

### 2.3 Deliberate v1 bug fixes (behavior changes, sign-off recorded here)

1. Ignore-dir matching becomes path-segment-based (v1 substring-matched, so `drafts` also excluded `my-drafts-post.md`; `ignorePath=false` excluded paths containing the literal string "false").
2. Invalid frontmatter **fails the build** with a clear message (v1 copied the raw `.md` into the output).
3. A page that fails to render fails the build with a non-zero exit code after reporting all failures (v1: unhandled rejections, partial output, exit 0). Search index entries are never `null`.
4. `--clean` works (v1 crashed on missing imports).
5. Pages without a `date` never crash collection sorting; they sort last.
6. `pagination.all` is computed over `site.posts`. v1 computed it over `site.pages` (standalone pages, which rarely carry dates), making it a near-guaranteed no-op; a next/prev sequence across dated posts was evidently the intent. Neither reference site renders pagination, and tomhazledine.com only uses per-collection pagination (`page.pagination.tags.articles`), so golden masters are unaffected — but the migration guide must call it out for existing blog templates.

**Added in T5, signed off by the maintainer 2026-10-24.** v1 edge cases with no effect on any of the three known sites (all content opens with `---`, no `index` folders or `index` permalinks):

7. Frontmatter is only recognised when the file opens with a `---` line; otherwise the whole file is body. v1 YAML-parsed everything before the first `\n---\n` *anywhere* in the file (so a frontmatter-less file with a `---` rule lost its first section, and one with none rendered empty). An empty block (`---\n---`) is `{}` (v1 treated it as invalid and copied the raw `.md`). CRLF delimiters are accepted.
8. `index` collapsing applies to the final path segment only. v1 replaced the first `/index/` anywhere, so `content/index/bar.md` became `/bar/`, and the bare permalink `index` became `/index/` rather than `/`.
9. Permalinks that resolve outside the output directory (`../x.html`) fail the build.
10. A page whose `layout` names a missing template still falls back as before, but the build reports a warning.

**Added in T6, signed off by the maintainer 2026-10-25.**

11. MDX content follows MDX 3 syntax: `{…}` in prose is a JavaScript expression (MDX 1 printed it literally). Literal braces need escaping (`\{`). Across the 36 known `.mdx` files this needed one edit: the deliberate test paragraph in `example/content/posts/2022-10-13-an-mdx-post.mdx`, escaped to reproduce v1's output exactly (the only sanctioned exception to the §8 rule against editing reference content). HTML comments remain auto-converted (§2.1).

**Added in T8, signed off by the maintainer 2026-10-25.**

12. A page missing from a pagination sequence (e.g. `excludeFromCollections: true` but tagged) gets `{ next: false, prev: false }`. v1 couldn't find it, so it gave `prev` = the newest page in that sequence. No known content hits this.

**Added 2026-11-28, signed off by the maintainer.**

13. A page with `excludeFromCollections: true` doesn't create collection groups. v1 (and v2 until T10) added its tag values to `collections.keys` with no pages in them.

### 2.4 Quirks to adjudicate during implementation

Each must be resolved with an explicit freeze-or-fix decision recorded in the migration guide:

- ~~rehype-highlight major-version bump~~ — resolved in T9: **accepted**. The only difference from v1 is highlight.js 11.11 marking `default` in `export default (…)` as `hljs-title function_` instead of `hljs-keyword` (an upstream grammar quirk; class names are otherwise unchanged).
- ~~`parseArgs` strips all dashes from flag names~~ — resolved in T9: **formalized**. Only `--flag` and `--flag=value` are accepted (`node:util` `parseArgs`, strict); an unknown flag or positional argument fails with the list of valid flags. Built in T12.
- ~~Braces in MDX prose~~ — resolved in T6 as §2.3.11.
- ~~MDX footnote markup~~ (found in T8) — resolved in T9 by §2.6: `.md` and `.mdx` share one pipeline, so footnotes use remark-gfm's markup everywhere, unmodified. Sites restyle footnotes once and provide an `sr-only` class (or equivalent) for the visually hidden "Footnotes" heading.
- ~~Tabs in MDX code blocks~~ (found in T11) — resolved in T9: **accepted**. MDX 1 expanded tabs to 4 spaces; MDX 3 keeps them, as `.md` code blocks always have. Sites set `tab-size` in CSS if they want them narrower than the browser's default 8.

### 2.5 Stylesheets (redesigned before T11, signed off by the maintainer 2026-10-26)

v1 compiled every site's styles with Sass, then PostCSS (autoprefixer + cssnano). v2 makes plain CSS the default and Sass opt-in, so sites that don't use Sass don't carry it.

- **Entry points are unchanged.** Every file in the `styles` dir (recursively) with no `_`-prefixed file or folder in its path is an entry point, written as `{appName.}name.css` at the same relative path in the output (subfolders kept, as in v1). `_` files are partials, only reached through imports. `styles: false` (the default) disables stylesheet handling.
- **Plain CSS by default, processed by esbuild** (already a dependency). `.css` entries are bundled (`@import` of local files is inlined), minified, and lowered to `cssTarget` (an esbuild target list; the default approximates browserslist `defaults` and is documented). Lowering covers modern syntax such as nesting, and adds the vendor prefixes esbuild knows for that target. It is not full autoprefixer coverage.
- **SCSS is opt-in.** `.scss` entries are compiled with `sass` loaded from the *site's* own dependencies, then go through the same esbuild step. If a site has `.scss` entries but `sass` isn't installed, the build fails, saying to add `sass` to its devDependencies. `sass` is not a jsssg dependency.
- **One transform hook.** `transformStyles(css, { file })`, available in JS/TS config only, receives each entry's CSS after Sass (if any) and before esbuild, and returns CSS (or a promise of it). This is how a site plugs in PostCSS, Tailwind, or anything else. There is no plugin system.
- **Bring your own pipeline.** With `styles: false`, any tool that writes into the `public` dir works: jsssg copies the output, and the dev server watches `public` (T13).
- **Output changes vs v1.** esbuild's minifier and lowering emit different CSS from cssnano + autoprefixer, so golden CSS diffs are expected. They're reviewed visually in the dev server and recorded as accepted differences, like any other.

### 2.6 Markdown pipeline (redesigned in T9, signed off by the maintainer 2026-11-22)

v1 rendered `.md` with markdown-it and `.mdx` with MDX 1: two engines and two plugin ecosystems, so the same Markdown produced different HTML depending on the file extension (footnotes, heading ids, highlighting, definition lists). v2 uses **one remark/rehype (unified) pipeline for both**, and takes each plugin's default output rather than reshaping it to match v1.

- **One plugin list.** `.md` and `.mdx` share the same remark and rehype plugins. `.mdx` compiles with `@mdx-js/mdx`; `.md` is parsed with remark-parse and rendered to HTML, with `rehype-raw` so raw HTML works as it did with markdown-it's `html: true`. Indented code blocks are off for both (MDX has none; v1 disabled them in markdown-it).
- **Defaults:** GFM (`remark-gfm`: tables, footnotes, strikethrough, autolinks), definition lists (`remark-definition-list`), heading ids (`rehype-slug`), and code highlighting (`rehype-highlight`, highlight.js class names). Each plugin's own defaults apply, e.g. a single `~` is strikethrough (as on GitHub) and heading ids follow GitHub's slugger.
- **Site plugins.** An optional `markdown` config key:
  - `remarkPlugins` and `rehypePlugins`: lists appended after the defaults. Each entry is a plugin, `[plugin, options]`, a package name, or `[name, options]`. Package names resolve from the site's own dependencies (like `sass`, §2.5), so they work in JSON config; plugin functions need `jsssg.config.js`/`.ts`.
  - `highlight: false` removes `rehype-highlight`, so a site can add a different highlighter (e.g. Shiki) as a rehype plugin.
  - The names follow `@mdx-js/mdx`, Astro and Docusaurus. jsssg passes these through to unified; it has no plugin system of its own.
- **Async plugins work in content.** MDX is compiled asynchronously before import (the module hook serves the compiled result), so plugins such as Shiki work. `markdown()` stays synchronous (templates call it during a synchronous render), so it fails with a clear message if a configured plugin is async.
- **`.md` output changes vs v1** (measured across docs, example and tomhazledine.com: 81 `.md` files):
  - Heading ids follow GitHub's slugger (`why-use-any-styling-at-all%3F` → `why-use-any-styling-at-all`), and `tabindex="-1"` is gone. Links to a heading's old id break.
  - Footnotes use remark-gfm's markup (as `.mdx` already did).
  - Code blocks are highlighted (previously `.mdx` only).
  - `~~text~~` renders `<del>` instead of `<s>`; a single `~` is strikethrough (escape it as `\~` for a literal tilde).
  - **Dropped markdown-it extensions:** attribute syntax (`{.class}`, from markdown-it-attrs) and implicit figures (a standalone image becoming `<figure>` with its alt text as `<figcaption>`). Sites rewrite these as HTML or add a remark/rehype plugin for them.
  - Malformed HTML that markdown-it mangled (indented HTML blocks wrapped in `<p>`, doubled closing tags) now parses correctly.
- **`markdown()` uses the site's pipeline.** It's imported from `jsssg`, so it can't see the site's config; `build()` hands it the site's pipeline for the duration of a build, so templates render Markdown exactly as content does. This is the one piece of process-wide state (§3 otherwise avoids it): one site builds per process, which is how the CLI runs. Outside a build (e.g. a unit test importing a template), `markdown()` uses the defaults.

### 2.7 Feed, sitemap and search (redesigned before T10, signed off by the maintainer 2026-11-28)

v1 rendered `feed.xml` and `sitemap.xml` as JSX templates through the HTML renderer, so both started with `<!DOCTYPE html>` and weren't valid XML. Other v1 bugs: URLs joined as strings (`https://site.com//page/` when `data.url` ends in `/`), every undated page's sitemap `lastmod` set to the build date (so the sitemap changed on every build), empty `<subtitle>`/`<author>` in the feed when unset, and search text with tags deleted and no spaces left (`Basic commandyarn jsssg`). v2 fixes these rather than reproducing them:

- **Plain functions, valid XML.** Feed and sitemap are built as strings with XML escaping, starting `<?xml version="1.0" encoding="UTF-8"?>`. No templates: `RSS`/`Sitemap` overrides are dropped (none of the known sites used them). Tests parse both as XML.
- **URLs** are resolved with `new URL(path, data.url)`, so a trailing slash on `data.url` never doubles.
- **Feed** (`rss: true`): which entries is unchanged from v1 (`posts` with a `date` and a non-empty body, newest first). Each entry's `content` is the page's single render (§3) with root-relative `href` *and* `src` made absolute (v1 only did `href`, so images broke in readers) and `<svg>` elements removed. Feed-level `<subtitle>` (`data.summary`) and `<author>` (`data.author`, `data.authorEmail`) are only written when set. `<updated>` is the newest entry's date.
- **Sitemap** (`sitemap: true`): every page except a `404.html` output, plus frontmatter `sitemap: false` to leave a page out (as in Hugo). v1 left out every `excludeFromCollections` page, which hid archive and landing pages from search engines; a site that relied on that adds `sitemap: false` where it wants it. `<lastmod>` is the page's `date`, and is omitted for undated pages.
- **Search** (`search: true`): same file and shape, so existing search UIs keep working: `searchFields` frontmatter + `url` + `content` (sentences of ≤240 characters), pages with `hideFromSearch: true` left out. `content` is the text of the page's render with a break between block elements, so words no longer run together.

### 2.8 CSS Modules (addendum for 2.1, not part of 2.0.0; decisions signed off by the maintainer 2027-01-01)

Templates and MDX can `import styles from "./Card.module.css"` to scope component styles, while global CSS (the `styles` dir, §2.5) keeps styling Markdown output. Driven by tomhazledine.com moving from SCSS to plain CSS. Opt-in with `cssModules: true`; without it, importing a `.module.css` file fails with a message naming the key.

- **Scoping is esbuild's** (`local-css`, already a dependency): local classes, `:global(...)`, and `composes` from the same file. Composing from another file isn't supported. Documented as that subset.
- **Load hook.** A site file ending `.module.css` is compiled in the (synchronous) load hook with `esbuild.buildSync` on a one-line JS stub re-exporting it, which yields both the class map and the scoped CSS (`transformSync` gives no map; `buildSync` can't take plugins). The module's default export is the class map, e.g. `{ card: "Card_card", title: "Card_card Card_title" }`. No named exports, since class names like `card-title` aren't identifiers. The same hook serves imports from MDX.
- **Readable names, unique filenames.** Class names are esbuild's `[File]_[class]`: deterministic, independent of absolute paths, and readable in devtools. Two `.module.css` files with the same filename anywhere in the site stop the build (as duplicate template names do, §2.2), because separately compiled files would otherwise produce the same names. No hash and no naming option.
- **Collected per build.** The hook records each module's scoped CSS in a store that `build()` empties before rendering. The generation query (§3) re-imports every module on each watch rebuild, so the store only holds modules the current build imported, and edits need no extra invalidation.
- **Processed once per module.** Each module's scoped CSS goes through the same stages as a styles entry (§2.5): `transformStyles` (with the module's `file`), then esbuild minification and `cssTarget` lowering, with `url()`s kept as written (so use absolute paths).
- **Per page: the CSS of the components that rendered.** A page gets every module imported by a template or MDX file whose JSX ran during that page's render, whether or not its classes appear in the HTML, so classes handed to client JS and `:global`-only files are included. Mechanism: the load hook gives each site module its own JSX runtime import, tagged with that module's URL, and `build()` sets the current page around each page's content and layout render, so every JSX call records "module X rendered on page P". (Templates and MDX both compile to the automatic `preact/jsx-runtime`, so the resolve hook can redirect that import per module; elements made by calling `h()`/`createElement` directly aren't tracked. The first 2.1 task is a spike proving this.) The page's CSS modules are those imported by each recorded module, directly or through the plain `.js`/`.ts` helpers it imports (not through other templates, which count only if they render themselves). A whole module is included even if the component used one class. Not covered: classes from a component that never rendered on the page (e.g. client JS applying them to markup it creates itself); those belong in global CSS.
- **Delivery: inline small, link large.** Per module: if its processed CSS is at most 4 KB (`inlineLimit`, configurable), it's inlined; otherwise it's written once as `modules/{appName.}Card.css` in the output and linked (a clash with another output file is a build error). Each page gets one `<style>` (its small modules) and a `<link>` per large module, inserted before `</head>`, after the global stylesheets so module rules win ties, in relative-path order so output is stable. A page without a `</head>` gets a build warning and no module CSS. Config: `cssModules: true`, or `cssModules: { inlineLimit: number }` (`0` links everything, `Infinity` inlines everything).
- **Client bundles are out of scope.** A site's own client-side bundler importing `.module.css` is a separate pipeline whose class names won't match; client JS gets scoped names from the server render (e.g. a data attribute).
- **Errors.** esbuild reports CSS syntax problems as warnings rather than errors; jsssg surfaces them with file, line and column, like other stylesheet messages.
- **Files.** `.module.css` files can live in the templates or content dirs. They're never templates (only `.jsx`/`.tsx` are), and the content scan doesn't copy them to the output. The package ships an ambient declaration (`declare module "*.module.css"`) that sites opt into for editors and `tsc`.
- **Tests:** class map; processed CSS (minified and lowered); name stability across builds; the duplicate-filename error; per-page inclusion (a page gets only the modules of components that rendered on it, including a `:global`-only module and one whose classes appear only in a data attribute; a page without the component gets nothing); an MDX import; inline vs linked around `inlineLimit`; a watch edit updating the HTML and the CSS; a syntax warning naming the file and line. Acceptance: a scratch site's `Card.jsx` imports `Card.module.css`; a page rendering `Card` has the scoped class and the matching rule (inlined, or linked if over the limit) and a page without `Card` has neither; editing the module in `--watch` updates both.

## 3. Architecture

**Monorepo.** pnpm workspaces (`pnpm-workspace.yaml`; the phantom `site` workspace is removed). `docs` and `example` depend on `"jsssg": "workspace:*"` so the local build is always linked — this replaces the v1 chore of pinning exact versions after every release.

**Package.** `jsssg` is pure ESM (`"type": "module"`), authored in TypeScript (strict, erasable-syntax style), compiled by `tsc` to `dist/` (plain ESM `.js` + `.d.ts` + source maps). No bundling, no bundled React. `bin` points at a thin CLI entry in `dist/`. Public exports: `markdown`, `version`, plus types `Config`, `Site`, `Page`, `PageProps`, `Pagination`. Published as `jsssg@2.0.0`. Node ≥ 24 (`engines` enforced; `module.registerHooks` needs ≥ 22, 24 chosen as the current LTS).

**Rendering.** Preact + `preact-render-to-string`. `jsxImportSource: "preact"` everywhere (tool source, user templates, compiled MDX). Static markup only in phase 1 — no client runtime is ever emitted by default.

**User-file loading.** A `node:module` hook (registered by the CLI at startup) transpiles user `.jsx`/`.tsx` (and `jsssg.config.ts`) at import time via esbuild `transformSync`, and serves `.mdx` already compiled asynchronously by `@mdx-js/mdx` (§2.6). No temp files, ever, anywhere. Templates are real ESM modules: they can import each other, npm packages, and shared utils. Site `.ts` helpers go through the same transform, so full TypeScript works everywhere (not just Node's erasable-only stripping). `preact` and `preact/*` imports from site files always resolve to jsssg's own copy: one Preact instance per build (hooks and context need it), and sites never install Preact themselves (they may add it as a devDependency for editor types). Watch-mode reloads cache-bust with a generation query string that the resolve hook propagates through the site's import graph, so editing a nested template takes effect; `node_modules` dependencies and jsssg itself load once per process.

**Pipeline.** A programmatic `build(options): Promise<BuildResult>` is the core API; the CLI parses args/config and calls it. No module-level mutable state; args/config/paths flow as an explicit context argument. Every async operation is awaited; `fs/promises` throughout; "Site generated" prints only when everything is on disk. Each page is rendered **exactly once**; RSS and the search index reuse the rendered HTML (RSS applies its absolute-URL/SVG-strip transforms to the shared render). Errors are collected per-page and reported together.

**Watch & serve.** Watcher covers content, templates, styles, and public dirs; rebuilds are debounced and serialized (no overlapping builds). Dev server is a small zero-dependency `node:http` static server (dev-only; index.html resolution + content types) replacing unmaintained `node-static`.

**Dependency policy.** Runtime deps limited to: preact, preact-render-to-string, esbuild, @mdx-js/mdx, unified + remark/rehype plugins (§2.6), hast utilities for the feed and search text (`hast-util-from-html`, `-to-html`, `-to-text`; §2.7), yaml, sharp, svgo. `sass` is loaded from the site's own dependencies when it has `.scss` styles (§2.5). Dropped: react, react-dom, @mdx-js/runtime, postcss, autoprefixer, cssnano (esbuild processes CSS), moment (native `Date`/`Intl` — dates are `YYYY-MM-DD` strings and Atom needs ISO 8601), xmldom (feed and sitemap are built as escaped XML strings, §2.7), node-static, node-watch (evaluate `node:fs` `watch` recursive vs. a maintained watcher).

**Islands (phase 2 sketch, for architectural headroom only).** An island marker (wrapper component or prop) records which components need hydration during the static render; a post-render step bundles each island entry (component + preact) with esbuild and emits placeholder-targeted hydration scripts. Phase 1 must keep the render path pluggable enough for this (render-time side-channel like the `<Image>` registry) but builds none of it.

## 4. Project structure

```
/                       pnpm workspace root (pnpm-workspace.yaml, .prettierrc)
├── jsssg/              the package (TypeScript src/ → dist/)
│   ├── src/            cli.ts, build.ts, config.ts, content/, render/, loader/, outputs/ (rss, sitemap, search), assets/ (styles, images, public), server/, watch/
│   ├── tests/          unit + integration (incl. building docs and example)
│   ├── v1/             read-only v1 source, shrinking as modules are ported; removed before 2.0.0
│   └── package.json    jsssg@2.0.0, type: module, bin → dist/cli.js
├── docs/               reference consumer (jsssg: workspace:*), content frozen, templates migrated
├── example/            reference consumer, same treatment
└── SPEC.md, CLAUDE.md, MIGRATION.md (pointer to the upgrade guide, docs/content/migrating.mdx)
```

Exact module boundaries inside `src/` are the implementer's call; the constraint is no circular imports and no module-level state.

## 5. Commands

Root scripts (pnpm):

```sh
pnpm build          # tsc-compile the jsssg package
pnpm test           # unit + integration tests, including building docs and example
pnpm test:unit      # unit tests only (vitest)
pnpm dev            # tsc --watch the package
pnpm docs:dev       # serve docs at :1337 with watch (uses local jsssg via workspace link)
pnpm docs:build     # build the docs site
pnpm example:dev    # serve example at :1337 with watch
pnpm example:build  # build the example site
pnpm release        # typecheck + test, then publish jsssg as `latest` (bump the version first; workspace:* handles linking). For a prerelease, run `npm publish --tag next` in jsssg/ instead
```

## 6. Code style

- Prettier per existing `.prettierrc` (4-space indent, no trailing commas, `arrowParens: "avoid"`)
- TypeScript strict mode; erasable-syntax-only TS (no enums/namespaces/parameter properties)
- Small functional modules; dependencies passed explicitly (context object), never imported as globals
- No classes unless genuinely stateful; no clever reduce-spread accumulators on hot paths (v1's O(n²) pattern)
- Comments only for constraints the code can't express

## 7. Testing strategy

**Golden masters first (before any v2 code).** Build `docs` and `example` with published v1 (`jsssg@0.1.15`), commit the raw output as `jsssg/tests/golden/` (normalization happens at compare time, so refining it never requires regenerating fixtures). The integration suite builds both sites with the local v2 and diffs against the fixtures. HTML comparison normalizes insignificant whitespace; feed/sitemap/search compared structurally.

**The golden diff is a report, not a target** (amended 2026-11-28). Each diff is triaged as a v2 bug (fix it), or a change that follows from §2 (accept it with a note). A diff is never fixed by reproducing v1's output when v1 was wrong or when a tool's default differs (§2.1). The golden fixtures and `accepted.json` were retired on 2027-01-02 (T16), once tomhazledine.com had migrated with only accepted diffs; they remain in git history. v2's own tests cover behavior from then on.

**Unit tests (vitest)** for the pure logic: URL/path building (permalink edge cases, `index` collapsing), frontmatter parsing (missing frontmatter, `---` hr in body, invalid YAML), config resolution order + deep merge, collection grouping/sorting (dateless pages, string-vs-array keys), pagination, search sentence chunking.

**Consumer verification.** `docs` and `example` must build from a clean checkout; `tests/consumers.test.ts` builds both as part of the suite, so `pnpm release` checks it.

No test for the SSG may depend on network access.

## 8. Boundaries

**Always:**
- Preserve the frozen content contract (§2.1)
- Fail the whole build loudly (non-zero exit) on any page/asset error
- Pure ESM in source and published artifacts
- Render each page exactly once per build

**Ask first:**
- Any change to inputs (content syntax, frontmatter, URLs, config keys, template props) beyond §2.2/§2.3
- Any output change a site or its readers would notice: removing an output, changing the `search-data.json` shape, or changing markup that site CSS or scripts are likely to target (e.g. footnotes). Output that only differs because a tool's default differs from v1 is accepted with a note, not asked about
- Adding any runtime dependency beyond §3's list
- Any change to frozen frontmatter/config semantics

**Never:**
- CJS artifacts, `require`, or dual-format publishing
- Temp files written into the user's source directories
- Silent partial builds or swallowed errors
- React as a dependency
- Client-side JavaScript in default output (islands are opt-in, phase 2)
- Editing content files in `docs/` or `example/` to make v2 pass (templates may be migrated; content may not). One sanctioned exception: §2.3.11.

## 9. Assumptions (confirmed by maintainer, 2026-10-24)

1. Published as `jsssg@2.0.0` under the same npm name
2. Node ≥ 24 minimum
3. Vitest as the test runner (dev-dependency only; "lean" applies to shipped sites, not devDeps)
4. v1 source is kept read-only in `jsssg/v1/` during the rewrite, excluded from build, tests, and the published package. Each v1 module is deleted in the commit that lands its tested v2 replacement; the folder is gone before 2.0.0, after which v1 survives only in git history
5. `docs`/`example` template migration to the new contract happens as part of this project and doubles as the migration guide's worked example
6. Phase 1 excludes islands, `<Image>`, and Pagefind entirely; they are specced only as architectural headroom
