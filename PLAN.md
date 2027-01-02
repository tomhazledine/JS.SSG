# PLAN: jsssg v2

Implementation plan for [SPEC.md](./SPEC.md). Goal ordering: **get the maintainer's real-world sites onto a stable v2 first**; islands, `<Image>` and Pagefind follow as 2.x minors.

## Sequencing principles

1. **Real sites are the acceptance test, not just `docs`/`example`.** The reference sites don't exercise pagination, vanilla `.js` templates at scale, or years of accumulated content edge cases. Each real site gets a v1 baseline captured up front and a diff-based migration at the end.
2. **Risk first.** The `node:module` loader hook + MDX v3 + Preact render is the least-proven part of the design; prove it end-to-end (tracer bullet) before building parity features on top of it.
3. **Templates migrate as early as rendering works.** v2 drops vanilla `.js` templates and function-name keying, so golden diffs are meaningless until the reference templates are ported. Porting them early also drafts MIGRATION.md.
4. **Release candidates before 2.0.0.** Ship `2.0.0-rc.N` to npm, move real sites over one at a time, and only tag `2.0.0` once they've all built cleanly on it.
5. **The real site informs v2; it doesn't specify it.** Its v1 baseline is a diff report, not a gate. Every diff is triaged as: (a) a v2 bug — fix in jsssg; (b) a spec-sanctioned change — accept with a note; or (c) a site-side hack or v1 quirk — the site migrates, and the fix is written up in MIGRATION.md. A blog finding only changes jsssg if it holds up for a generic site; "my blog needs it" isn't enough on its own. Default is (c).
6. **v1 shrinks as v2 grows.** v1 source sits read-only in `jsssg/v1/`. Each task deletes the v1 modules it fully supersedes in the same commit that lands their tested v2 replacement, so what's left is what hasn't been ported. Anything still there at T14 is a missed spec item. The folder is gone before T16.
7. **Nothing from phase 2 is built in phase 1.** It only shapes one seam: a render-time side-channel (T6).
8. **Defaults over parity** (added 2026-11-28, after T9b). Content keeps working; output follows the tools' defaults and is correct (SPEC §2.1). Matching v1's output is never a reason on its own to keep a quirk, add a module, or reshape a tool's output. When a golden diff appears, first ask whether v1 was wrong.

## Branch rules (while `v2` is mid-rewrite)

`docs:build` and `example:build` were broken on `v2` from T3a until T7; both build again from T7, and `docs:dev`/`example:dev` (`--serve --watch`) work again from T13. Nothing automated builds this branch, and these rules still apply:

1. **v1 fixes go on `main`.** A v1 patch for tomhazledine.com branches off `main` and publishes `0.1.x` from there; `v2` never produces a v1 release.
2. **`v2` doesn't merge into `main` before Checkpoint 2** (both reference sites build and pass golden).
3. **tomhazledine.com moves to v2 only via a published release candidate** (T14–T15), never by linking to this branch.

## Phase 0: Baseline

### T1: Commit spec and resolve open assumptions — XS

Commit `SPEC.md`, `CLAUDE.md`, `PLAN.md` on `v2`. Sign off or amend SPEC §9.

- [x] §9 assumptions confirmed/edited in SPEC.md
- [x] Docs committed on `v2`

### T2: Capture golden masters — M

Build `docs` and `example` with published `jsssg@0.1.15`; commit normalized output to `jsssg/tests/golden/`. Write the normalize + diff script (whitespace-insensitive HTML; structural XML/JSON).

- [x] `tests/golden/{docs,example}/` committed with a README noting the v1 version and capture command
- [x] Diff script reports zero diffs against a fresh v1 build (proves normalization is stable)
- [x] **tomhazledine.com** (`../tomhazledine_jsssg`): fresh v1 build (`jsssg --images`) captured outside this repo (e.g. `../tomhazledine_jsssg/.v1-golden/`, gitignored there), diffable with the same script

### T3: pnpm + package skeleton — S

pnpm workspaces (drop phantom `site`), `workspace:*` links ✅ done in `T3a`; `jsssg/` as `type: module` TS package (strict, `erasableSyntaxOnly`), `tsc` → `dist/`, vitest, `engines.node >=24`. v1 `src/` moves to `jsssg/v1/` (read-only reference; see principle 6).

- [x] `pnpm install && pnpm build && pnpm test:unit` pass on a placeholder test
- [x] `dist/cli.js` runs and prints version
- [x] `bin` points at a committed shim (e.g. `bin/jsssg.js` → `import "../dist/cli.js"`) so pnpm links the bin on a fresh checkout before `dist/` exists
- [x] No `require`/CJS in source or `dist/`

### Checkpoint 0

- [x] Golden fixtures for reference sites + real-site baselines exist
- [x] Review with maintainer

## Phase 1: Tracer bullet (highest risk)

### T4: User-file loader hook — S

`module.registerHooks` transpiling `.jsx`/`.tsx` via esbuild `transformSync` (`jsxImportSource: preact`). Query-string cache busting.

- [x] A `.jsx` template importing another `.jsx` file and an npm package loads with no temp files
- [x] Re-import with a new query string picks up an edited file (including nested imports, via generation propagation)
- [x] Unit tests cover both (integration tests run in a child `node` process; Vitest's module runner bypasses Node hooks)
- Notes: site `.ts` helpers also go through esbuild; `preact` always resolves to jsssg's copy; errors map to original source lines. `v1/jsx.js` deleted.

### T5: Minimal `build()` for `.md` — M

Context object (no module state), content scan with segment-based ignore (§2.3.1), frontmatter parse that fails loudly (§2.3.2), path/URL building, markdown-it with full plugin set, layout resolution (frontmatter `layout` → `Main` → built-in default), filename-keyed default-export templates, Preact render, verbatim copy of non-markdown files.

- [x] Unit tests: paths/permalinks/index collapsing, frontmatter edge cases (none, `---` hr in body, invalid YAML), ignore matching
- [x] `example` `.md` pages build (templates ported ad hoc for the spike; formalized in T7)
- Notes: pages render in memory and nothing is written unless every page succeeds. Integration tests run `dist/` in a child process (Node can't run jsssg's own `.tsx` sources); Vitest's global setup compiles first. Markdown parity vs v1's exact plugin versions: 79/83 bodies byte-identical across all three sites; the 4 that differ are tomhazledine.com posts with leftover Nunjucks `{% %}` tags that markdown-it-attrs v4/v5 turn into different (invisible) junk attributes → T15 triage. Spike diffs vs golden: only the `<div>` wrappers added by ad-hoc ports of `Home.js`/`Post.js` → see T7. v1 edge-case changes proposed as SPEC §2.3.7–10.

### T6: MDX via the loader — M

`@mdx-js/mdx` compile in the hook with the `const { page, site } = props` prologue, templates provided as components, real ESM imports, deflist/slug/highlight plugins. Introduce the render-time side-channel (per-render registry passed via context) — empty in phase 1, it's the islands/`<Image>` seam.

- [x] Existing `docs` `.mdx` content renders with no content edits (one template change: `Callout` renders parsed `children`; see SPEC §2.2)
- [x] An `.mdx` file with an `import` statement works
- [x] Each page rendered exactly once (assert via counter in test)
- Brace semantics resolved: MDX 3 (SPEC §2.3.11); `example` test paragraph escaped.
- Notes: MDX 3 via the loader, frontmatter blanked line-for-line so errors point at the right line (`file:line:col`). HTML comments auto-converted (fixed 3 of 4 failing blog files). Render seam: every page body and layout goes through `render/html.ts`. Spike vs golden: `example` MDX pages match exactly; `docs` differs only in highlight.js grammar (T9) and the rendered jsssg version.

### Checkpoint 1

- [x] Both reference sites produce HTML for every page through v2
- [x] Decision point: if the hook approach has proven shaky, revisit before building on it (signed off: the hook approach holds; proceeding)

## Phase 2: Content-contract parity

**Order revised 2026-10-26:** T11 → T13 → T9 → T10 → T12 (T9b added after T9, 2026-11-22; T10 redesigned per SPEC §2.7, 2026-11-28), so the maintainer can review output in a browser sooner (T9's markup decisions are easier with rendered pages). T13 needs only minimal `--serve`/`--watch`/`--port` parsing; T12 formalises the CLI.

### T7: Port reference templates + start MIGRATION.md — M

Port `docs/templates` and `example/templates` to default-export, filename-keyed `.jsx`/`.tsx` (e.g. `Home.js`/`Post.js` string templates → JSX). Record each change type in MIGRATION.md as a worked example.
Open question from T5: string templates inject `${content}` bare, but JSX can only inject raw HTML via an element's `dangerouslySetInnerHTML`, so a straight port adds a wrapper `<div>`. Either accept those diffs (template change → output change) or document the parent-element pattern (`<body dangerouslySetInnerHTML={{ __html: `<h1>…</h1>${content}` }} />`, as the built-in default does) to reproduce v1 output exactly.

- [x] No content files touched in `docs/` or `example/` (beyond the signed-off §2.3.11 escape)
- [x] Page HTML diffs vs golden are only whitespace/attribute-order noise, or logged for T8/T9
- Notes: `pnpm test:golden` builds both sites and diffs against v1. `tests/golden/accepted.json` lists `pending` paths owned by later tasks (skipped) and `accepted` differences (pinned by hash, or masked for volatile values), each with a reason. Further changes to an accepted file, and acceptances that no longer apply, fail the test. Accepted so far: the `docs` version string and the two `example` string-template ports (wrapper `<div>`). MIGRATION.md started.

### T8: `site` object, collections, pagination — S

`allPages`/`pages`/`posts`, `collections.keys`/`.pages`, date sort with dateless-last (§2.3.5), pagination over `posts` (§2.3.6). Export `Site`/`Page`/`PageProps`/`Pagination` types with the `excludeFromCollections` double duty documented.

- [x] Unit tests: grouping (string vs array keys), sorting, pagination next/prev
- [x] Linear-time construction (no reduce-spread): one grouping pass per key; pagination sequences precomputed once per build, so each page's links are a lookup
- Notes: content order is folder-by-folder (matches v1's walk on all three sites). Blog spike (scratch copy, imports rewritten, Nunjucks lines removed): 80/98 pages match v1 exactly, including every `PostNav` and collection page. The other 18 are MDX 1→3 content changes (T15), highlight.js (T9), and footnote markup (T9). Added remark-gfm: MDX 1 had GFM built in and 10 blog posts use tables/footnotes/strikethrough. SPEC §2.3.12 (pagination for pages outside a sequence) signed off.

### T9: Markdown/highlight parity adjudication — S

Resolve §2.4: rehype-highlight output vs golden; `parseArgs` dash stripping; MDX footnote markup (remark-gfm vs MDX 1, found in T8); tabs in MDX code blocks (MDX 1 expanded them to spaces; MDX 3 keeps tabs, which browsers render 8 wide without `tab-size`; found in T11 on `so-long-and-thanks-for-all-the-sass`). Record freeze-or-fix in MIGRATION.md.

- [x] Highlight, flags and tabs decisions recorded (SPEC §2.4, MIGRATION.md); golden diffs for code blocks accepted with a note
- [x] MDX footnote markup decided and implemented (split out by the maintainer; resolved by T9b: remark-gfm's markup everywhere)
- Notes: highlight.js 11.11's only change on the reference sites is `default` in `export default (…)` → `hljs-title function_` (4 `docs` pages, accepted). Flags: strict `--flag`/`--flag=value`, unknown flags fail (built in T12). Tabs: kept, as `.md` always has; MIGRATION.md suggests `tab-size`. Footnotes: `.md` unchanged from v1; `.mdx` options are v1's MDX 1 markup, markdown-it-footnote's (same as `.md`), or remark-gfm's as-is. The blog's sidenotes CSS targets v1's classes in 6 `.mdx` posts.

### T9b: One Markdown pipeline for `.md` and `.mdx` — M

Per SPEC §2.6 (added in T9 after footnotes exposed the two-engine split): replace markdown-it with the shared remark/rehype pipeline; compile MDX asynchronously before import so async plugins work; `markdown()` uses the same pipeline. Remove markdown-it and its plugins.

- [x] `.md` and `.mdx` render the same Markdown to the same HTML (tests: footnotes, headings, code, tables, deflists, strikethrough, raw HTML)
- [x] Golden: `.md` page diffs in `docs`/`example` accepted with notes (heading ids, highlighting)
- [x] An async rehype plugin works in content; `markdown()` reports a clear error for one
- [x] `markdown()` in a template renders with the site's pipeline during a build (site plugins apply), and with the defaults outside one
- [x] MIGRATION.md: the §2.6 output changes with before/after and how to fix each (the blog's specific spots are listed in T15)
- Notes: `markdown` config is built here (package names resolved with `importFromSite()`, `[name, options]`, `highlight: false`), so it already works from `config.json`; T12 adds plugin functions via JS/TS config. MDX is compiled with async `compile()` just before import and the sync module hook picks the result up (falling back to `compileSync`). Byte-level: the two serializers differ only in whitespace between table tags and how boolean data attributes are written (`=""`/`="true"`); rehype-stringify uses named entities (`&lt;`) to match Preact. Golden: `docs` needed no new acceptances; `example/first-post` re-accepted (implicit figure gone). markdown-it and its 5 plugins removed.
- Spike (T9): 81 `.md` files across the three sites rendered through remark/rehype vs markdown-it. Changes, by file count: heading ids 50, footnotes 18, highlighting 13, Nunjucks leftovers 7 (T15), implicit figures 6, attribute syntax 5, single `~` 3, `<s>`→`<del>` 3; the rest serializer noise or markdown-it HTML bugs fixed.

### T10: Outputs — RSS, sitemap, search — M

Per SPEC §2.7 (redesigned 2026-11-28; the original criterion, "structurally equal to golden", would have reproduced v1's invalid XML): feed and sitemap as plain functions producing escaped XML, no `RSS`/`Sitemap` templates; reuse the single render; `search-data.json` keeps its shape with text extracted properly. Also SPEC §2.3.13 (excluded pages don't create collection groups). Delete `v1/rss.js`, `v1/sitemap.js`, `v1/search.js`, `v1/defaults/`.

- [x] `feed.xml` and `sitemap.xml` parse as XML; URLs never double their slash; feed `href`/`src` are absolute and `<svg>` is stripped; empty `subtitle`/`author` are omitted
- [x] Sitemap: every page except `404.html` and `sitemap: false` pages; `lastmod` only for dated pages (output is the same on every build)
- [x] Search: same shape as v1 (`searchFields` + `url` + `content` sentences ≤240 chars), `hideFromSearch` respected, never `null` entries, words separated across block elements (unit tests for text extraction and chunking)
- [x] Golden diffs for the three files reviewed and accepted with notes (expected: entry sets match v1 apart from the sitemap's added pages; markup differs as §2.7 says)
- [x] MIGRATION.md: feed/sitemap/search changes, `sitemap: false`, RSS/Sitemap template overrides removed
- Notes: `src/outputs/`: each page body is parsed once into a hast tree (`hast-util-from-html`), shared by the feed (`href`/`src` absolutized, `<svg>` dropped, `hast-util-to-html`) and search (`hast-util-to-text`, which breaks between block elements like `innerText`); new deps per SPEC §3. Feed/sitemap are escaped strings; tests validate them with `fast-xml-parser` (devDependency). Golden vs v1: same feed entries in the same order, same search entries, same sitemap pages apart from `example`'s homepage (now listed). Pinned acceptances can now also carry masks (`accept.mjs --pin`), applied before hashing, for the jsssg version in the `docs` feed and search index. §2.3.13 (no empty collection groups) done. `v1/rss.js`, `v1/sitemap.js`, `v1/search.js`, `v1/defaults/` deleted.

### T11: Assets — public files, stylesheets, `--images` — M

Per SPEC §2.5: copy the public dir; compile entry stylesheets (`_` files skipped) to `{appName.}name.css` with esbuild (bundle, minify, `cssTarget`); `.scss` entries compiled with the site's own `sass` first, with a clear error if it's missing; port `--images` unchanged (sharp resize sizes, svgo, copy icns/ico/gif). Remove sass/postcss/autoprefixer/cssnano from jsssg.

- [x] Public files match golden for `docs` (and the blog spike)
- [x] `.css` and `.scss` entries both compile; partials are skipped; a missing `sass` fails with the install hint
- [x] `docs` CSS diffs vs golden recorded as accepted after visual review in the T13 dev server
- [x] `--images` produces the same file set and dimensions as v1 on the blog's images dir
- Notes: `sass` is loaded from the site via `importFromSite()` (a virtual module in the site root, so Node resolves it as the site would, with no `createRequire`). Repeated Sass deprecations are collapsed into one warning per type. Everything is rendered and compiled before anything is written; public files override generated output (with a warning), then stylesheets. `docs` now has `sass` as a devDependency. `docs/app.css` vs v1: differences are cssnano's restructuring (sorted declarations, merged rules, minified custom-property values) and dropped obsolete prefixes (`::-moz-selection`, `-webkit-appearance`); no rule-level changes found, visual check pending. Blog spike with `--images`: every public file, stylesheet and image present, all 378 raster sizes match v1's dimensions; 16 SVGs differ (svgo 3 → 4: legacy attributes dropped, `viewBox` added in places, 4–11% smaller, same elements) → accepted in T15 triage. Build with images: 3.1s (v1 4.5s).

### T12: Config, CLI, errors — S

Config resolution order (`jsssg.config.ts` → `jsssg.config.js` → `config.json` with deprecation + ignored-files warning; no `jsssg.config.json`, SPEC §2.1 amended 2026-11-28), deep merge, all CLI flags, working `--clean`, per-page error collection, non-zero exit, "Site generated" only when everything is on disk.

- [x] Unit tests: resolution order, merge
- [x] `cssTarget` and `transformStyles` (JS/TS config only) per SPEC §2.5; a `transformStyles` test using a real PostCSS plugin as a devDependency
- [x] `markdown.remarkPlugins`/`rehypePlugins`/`highlight` per SPEC §2.6: built in T9b (package names, options, `highlight`, tested with plugin packages in the site's `node_modules`); left for T12 is plugin functions from `jsssg.config.js`/`.ts`
- [x] A deliberately broken page → all failures reported, exit code ≠ 0, no "Site generated"
- Notes: flags via `node:util` `parseArgs` (strict): unknown flags, single-dash flags and positionals exit 2 with the usage text; a bad `--port` too. Added `--help` (the usage text already existed for errors). `--verbose` prints the config file used and per-build counts. `--clean` empties the output dir after rendering succeeds (so a failed build leaves it alone), keeps `images/` unless `--images`, and refuses when the output dir contains the site root or a source dir (e.g. `out: "."`); in watch mode it applies to every rebuild, which fixes stale output from deleted pages. JS/TS config loads through the module hook; its default export must be an object. `transformStyles` runs after Sass and before esbuild; tested with real PostCSS (devDependency) from a site's `jsssg.config.js`, alongside a Markdown plugin function. `tests/integration/cli.test.ts` drives `dist/cli.js` for flags, config files, failures and `--clean`. Every v1 module is now ported, so `jsssg/v1/` is deleted (CLAUDE.md's architecture notes rewritten for v2).

### Checkpoint 2

- [x] `pnpm test:golden` passes for `docs` and `example` (zero diffs or every diff accepted with a note)
- [x] `pnpm example:build && pnpm docs:build` pass from a clean checkout
- Notes (2026-11-28): verified on a fresh clone of `v2` at `a0d614b`: `pnpm install --frozen-lockfile` compiles jsssg (new `prepare` script; before it, a fresh checkout had no `dist/` and both site builds failed), both sites build, and the full suite passes (160 tests, golden included).

## Phase 3: Dev loop

### T13: Watch + serve — S

Zero-dep `node:http` static server (index.html resolution, content types), watcher over content/templates/styles/public, debounced + serialized rebuilds, cache-busted template reloads.

- [x] Editing a template, a content file, a stylesheet, and a public file each trigger exactly one rebuild with fresh output
- [x] Rapid saves never overlap builds
- Notes: `node:fs` `watch({ recursive: true })` (no watcher dependency) over content/templates/public/styles; events under the output dir are dropped so a build can't retrigger itself. Rebuilds debounce at 100ms and serialize: a save mid-build queues exactly one follow-up (unit-tested with fake timers; `tests/integration/dev.test.ts` drives the real CLI and counts rebuilds per edit). Each rebuild bumps the loader generation, so nested template edits take effect. A failed build in dev mode is reported and the process keeps watching. The server resolves directories to `index.html`, redirects `/dir` → `/dir/`, serves a site's `404.html` if present, sends `Cache-Control: no-store`, and rejects paths that escape the output dir. `--port=0` picks a free port; a taken port moves up to the next free one (up to 20 tries, with a notice), and the server listens before the first build so the default `data.url` matches. Stopping: Ctrl-C (including the extra SIGINT pnpm forwards), or `q` when stdin is a terminal and jsssg is the foreground job (raw mode, so Ctrl-C and Ctrl-Z are handled as keys; foreground checked with `ps` at start and on SIGCONT, so `&`/`bg` jobs never touch the terminal). All of these exit 0 with "Stopped". Not handled yet: `--images` runs with the first build only; `config.json` is read once at startup (edits need a restart, and T12 owns config); deleted content leaves stale output until `--clean` works (T12). `pnpm docs:dev`: first build 283ms, rebuilds ~110ms.

## Phase 4: Real-world rollout (the stability gate)

### T14: Finish MIGRATION.md + publish `2.0.0-rc.1` — S

- [x] Guide covers every §2.2/§2.3/§2.4 change with before/after
- [x] Docs site content updated for v2 (vanilla `.js` templates page, MDX syntax notes): a normal content change made after golden parity is proven
- [x] `pnpm release` publishes under the `next` dist-tag (so `latest` stays on v1): `jsssg@2.0.0-rc.1` published 2026-11-28 (`next`; `latest` still 0.1.15). The first attempt 404'd: pnpm 11 doesn't use the token from `npm login`, so `pnpm release` now runs `npm publish`; npm 11 was also silently dropping the `./bin/jsssg.js` bin entry, fixed as `bin/jsssg.js` and checked by installing the packed tarball into a fresh site
- Notes: MIGRATION.md gained a checklist and the missing spec items (dropped `mdx`/`args`/`config` exports and the new types, `import` in MDX, empty/CRLF frontmatter, permalinks outside the output dir); its intro now matches SPEC §2.1 (output follows tool defaults). Docs: `yarn` → `npx`/`npm install`, `jsssg.config.js` everywhere, configuration page lists every v2 key (`imageSizes`, `cssTarget`, `transformStyles`, `markdown`) and drops the bogus `clean` key, commands page rewritten (strict flags, `--clean`, `--help`, `--verbose` output), MDX page rewritten for MDX 3 (imports and inline expressions now work) with a Markdown plugins section, assets page: plain CSS default, Sass opt-in, `transformStyles`; `feature-js-templates` kept at its URL as a short removal notice (out of the menu, sitemap and search). Fixed two links broken since v1 (`/feature-mdx`, `/features/taxonomies`). Every `docs` page re-accepted in golden (the menu changed on all of them). `pnpm release` = typecheck + test + `pnpm publish --tag next --publish-branch v2`; the package ships `bin/`, `dist/` and README (131 files, 51 kB). `docs:publish` deploys jsssg.org to production: hold until 2.0.0 is `latest`, so the site doesn't document v2 while npm installs v1.

### T15: Migrate tomhazledine.com — M

Known migration items from the survey: rewrite `./X.js` sibling imports to `./X.jsx`; keep `import { markdown } from "jsssg"` working; `config.json` → `jsssg.config.js` (`export default {…}`); point `jsssg` dep at the rc; drop now-unneeded `react`/`react-dom` deps if nothing else uses them; delete the two Nunjucks `{% include %}` lines in `web-audio-delay.mdx` (fail under MDX 3, visible junk on the live site today); clean up the leftover `{% %}` tags in 4 `.md` posts (T5 markdown parity). From the T8 spike: fix `layout: article.njk` in `podcasts-for-nerds/pending.md` and `success.md` (falls back silently today); `NewsletterSignup`'s `required=""` (React dropped it, Preact keeps it: decide whether the field should be required); `<Maths string="\\…">` attribute escapes, 18 uses in 3 posts → `string={"\\…"}`; one `alt="…\n…"` in `llm-related-posts`; `<figcaption>` text on its own line now becomes a `<p>` (7 posts). Styles: either add `sass` as a devDependency (quickest; Sass `@import` deprecation warnings until Dart Sass 3) or convert the 81 `.scss` files to plain CSS (mostly `@import` partials → CSS `@import`, plus 1 mixin, 15 `@extend`, 3 functions); drop the unused `postcss.config.cjs`. Build, diff against its T2 baseline. Every diff is fixed in jsssg (→ new rc) or accepted and noted.

From the one-pipeline switch (T9b, SPEC §2.6; found by the T9 spike):

- **Sidenotes CSS** (`assets/scss/_components.sidenotes.scss`): footnotes now use remark-gfm's markup in every post. Swap `.footnote-ref` → `[data-footnote-ref]` (now on the `<a>`, inside a plain `<sup>`) and `.footnote-backref` → `[data-footnote-backref]`; delete the `.footnotes-sep` / `.footnotes hr` rule (no `<hr>` any more). Add an `.sr-only` utility: the footnotes section now starts with `<h2 class="sr-only">Footnotes</h2>`, and the blog has no such class, so it would show. `_base.layout.scss` only uses `.footnotes`, so it's unaffected, and `sidenotes.js` needs no change (it only uses `.footnotes`, `li` ids and `a[href]`). Reference text in `.md` posts changes from `[1]` to `1`.
- **Attribute syntax** (markdown-it-attrs) is no longer supported. Rewrite as HTML: `falling-back-in-love-with-music.md` lines 26 and 50 (`---{.hr--bump}` → `<hr class="hr--bump" />`); `futura-for-the-win.md` line 16 (`![…](…){.figure--left}` → `<figure class="figure--left"><img …></figure>`).
- **Implicit figures** (a standalone image → `<figure>` + `<figcaption>` from its alt) are gone: 11 images in 6 posts (`first-post`, `bullet-journal-workflow`, `futura-for-the-win` ×2, `installing-acoustic-panels` ×4, `falling-back-in-love-with-music`, `oblique-strategies-via-npx`). Either write them as `<figure>` HTML, or add a rehype plugin for it in config (check the styling either way; v1 also emptied `alt`, which now keeps its text).
- **Single `~` is strikethrough:** `podcasting-equipment.md` lines 33–51 use `~£85`-style prices, which now pair up into strikethrough; escape as `\~`. `adding-rss.md` line 30 and `fullpage-screenshots-in-firefox.md` line 33 look like intended strikethrough (v1 showed the tildes): keep, or switch to `~~…~~` for clarity.
- **Heading ids change** in `.md` posts (GitHub slugger; `tabindex="-1"` gone). `podcasting-equipment.md`'s hand-written table of contents links to the old ids (`#1%2E-microphones`, `#2%2E-connections`, `#3%2E-software`, `#so-what-should-i-use%3F`): update to `#1-microphones`, `#2-connections`, `#3-software`, `#so-what-should-i-use`. No other post links to a `.md` post's heading. (`rugby-world-cup-2019.md`'s `#rugby-pools` link is already broken in v1: no such id.)
- **Code blocks in `.md` posts are highlighted** now (13 posts), like `.mdx`: check they look right with the site's theme.
- **`markdown()` in templates** (10 calls) renders with the same pipeline as content, so the footnote/heading/highlight changes apply there too.

From the outputs redesign (T10, SPEC §2.7):

- **Sitemap now lists `excludeFromCollections` pages** (v1 skipped them). The 14 archive pages joining is a gain. Add `sitemap: false` to pages that shouldn't be indexed: `search.md`, `newsletter/pending.md`, `newsletter/success.mdx`, `podcasts-for-nerds/pending.md`, `podcasts-for-nerds/success.md` (`404.md` is left out automatically). Decide on `newsletter/index.md` and `articles/2021-01-17-adding-rss.md` (both `excludeFromCollections`).
- **Search text** separates words across block elements, which should improve matches in `assets/js/search/`; the file's shape is unchanged.
- [x] Site builds on the rc with only accepted diffs
- [ ] Deployed and live for a soak period
- [ ] Any gaps found are fed back into MIGRATION.md

Progress (2026-11-29): migrated on the blog's `jsssg-v2` branch against rc.1; no jsssg bugs found. Every diff against `.v1-golden` is fixed in content or accepted. Corrections to the lists above: implicit figures were 10 images in 5 posts (no `first-post`); `adding-rss.md` isn't `excludeFromCollections` (stays in the sitemap, as does `newsletter/index.md`); `required` kept as a real boolean. Extra content fixes the spike missed: a doubled `<p><p>` (voronoi post), a caption split into three paragraphs (known-pleasures), and a bare `<html>` in dark-mode that browsers dropped (in v1 too). The one remaining reported diff (stacked-sparklines `data-caption-html`) is a `diff.mjs` false positive: its tag splitter stops at a `>` inside an attribute value; the output is valid. Open: the 34 repeated Sass deprecation lines per build (3 deprecations × 12 entry stylesheets).

### T16: Tag `2.0.0` — XS

- [ ] tomhazledine.com live on the latest rc
- [ ] Upgrade path findable by anyone who meets v2 through npm, before promoting to `latest` (existing sites on `^0.1.15` can't jump to 2.0.0 by themselves, since a caret on 0.x stays within 0.1.x; the people at risk are fresh installs, `jsssg@latest`, and readers of the npm page or jsssg.org):
    - [x] Migration guide on jsssg.org (`docs/content/migrating.mdx`, `/migrating-from-v1/`), linked from the home page and getting-started; `MIGRATION.md` becomes a pointer to it
    - [x] Package README (the npm page): what v2 is, Node 24+, quick start, a prominent "Upgrading from 0.1.x" link
    - [x] Install line says `jsssg@2`, not the rc-era `jsssg@next`
    - [ ] A pointer for v1 users who stay put: jsssg.org will only document v2, so the guide links to the 0.1.15 package and a `v0.1.15` tag (pushed at `8320f8a`, the published source)
    - [x] Docs config `data.latest` says 2.0.0 and its release date (the home page shows it). Also fixed `data.url`: it was `https://docs.jsssg.com/`, a dead domain, so jsssg.org's sitemap and feed linked nowhere; now `https://jsssg.org/`
    - [ ] GitHub release for `v2.0.0`: the breaking changes in brief, linking to the guide
- [ ] Full test suite passes (`jsssg/v1/` is already gone); promote to `latest`. Prepared 2027-01-02: version 2.0.0, `pnpm release` publishes as `latest` (no `--tag next`); tests pass and the packed tarball installs and builds a fresh site
- [x] Retire the v1 golden fixtures, `accepted.json` and the golden test (SPEC §7): v2's own tests cover behavior from here. Done 2027-01-02, after the blog migrated with only accepted diffs. At retirement it had drifted: the 2026→2027 rollover in `example/mdx-post` and unaccepted docs edits. `tests/consumers.test.ts` keeps building `docs` and `example` in the suite.
- [x] Root `README.md` (the GitHub page) describes v2 and the repo, not v1's 2022 roadmap
- [ ] `pnpm docs:publish` straight after `latest` is promoted, not before: the docs tell people to `npm install jsssg`, which must give v2
- [ ] Smoke-test jsssg.org: the getting-started steps work in a fresh directory against the published package

## Phase 5: 2.x follow-ons (after stable)

Each is a separate spec addendum → plan, built on the T6 side-channel:

- 2.1 CSS Modules (`import styles from "./Card.module.css"` in templates and MDX). Spec'd in SPEC §2.8 (decisions signed off 2027-01-01): readable `[File]_[class]` names with unique filenames; per-page CSS for the components that rendered on each page (tracked through a per-module JSX runtime), inlined up to 4 KB per module and linked above; `transformStyles` after scoping. Asked for by tomhazledine.com, not needed for its SCSS → CSS move.
- 2.2 Islands (opt-in Preact hydration)
- 2.3 `<Image>` component (supersedes `--images`)
- 2.4 Pagefind search (opt-in)

## Risks

| Risk                                                                            | Impact | Mitigation                                                                    |
| ------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `registerHooks` + MDX v3 edge cases (sync hook vs async MDX compile)            | High   | Tracer bullet T4–T6 before parity work; Checkpoint 1 is an explicit go/no-go  |
| Real sites use features the reference sites don't (pagination, odd frontmatter) | High   | Real-site baselines in T2; rc rollout in T15                                  |
| rehype-highlight markup changes                                                 | Med    | Adjudicate in T9 against golden                                               |
| Template porting effort on real sites is larger than expected                   | Med    | MIGRATION.md drafted from T7 onward; port one site before committing to 2.0.0 |
