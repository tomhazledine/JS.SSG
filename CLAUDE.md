# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

JS.SSG (`jsssg`) — an opinionated static site generator published to npm. pnpm workspaces monorepo (`pnpm-workspace.yaml`):

- `jsssg/` — the SSG itself. v2 TypeScript source in `jsssg/src/` (tsc → `dist/`); v1 source kept read-only in `jsssg/v1/` until each module is ported
- `docs/` — documentation site (jsssg.org), built *with* jsssg
- `example/` — test/demo site, also built with jsssg

**The `v2` branch is mid-rewrite** — see `SPEC.md` (the contract) and `PLAN.md` (task order and status). The architecture notes below describe **v1**; file names refer to `jsssg/v1/`. When a task ports a v1 module, delete that module in the same commit.

## Commands

All commands run from the repo root via workspace scripts:

```sh
pnpm build            # tsc-compile jsssg/src → jsssg/dist
pnpm dev              # tsc --watch
pnpm test             # vitest (all tests)
pnpm test:unit        # vitest, unit tests only
pnpm typecheck        # tsc over src/ and tests/ (Vitest doesn't typecheck)
pnpm docs:build       # build the docs site (broken until ~Checkpoint 1)
pnpm example:build    # build the example site (broken until ~Checkpoint 1)
pnpm clean            # remove node_modules and build outputs
```

Formatting follows `.prettierrc` (4-space indent, no trailing commas, `arrowParens: "avoid"`). TypeScript is strict and erasable-syntax-only; relative imports use `.ts` extensions (rewritten to `.js` by `tsc`).

**Testing anything that goes through the module loader** (`src/loader/`): Vitest's module runner bypasses Node's `registerHooks`, so those tests run scenarios in a child `node` process via `tests/support/node-script.ts`, importing `src/` directly (Node 24 runs the erasable-syntax TS as-is).

**v1 no longer builds in-repo, and the consumer sites won't build until roughly Checkpoint 1** (see branch rules in `PLAN.md`): the yarn → pnpm switch re-resolved dependencies (`pnpm import` ignores yarn.lock versions), and v1's esbuild bundle breaks on the newer `browserslist`. The v1 reference is the published `jsssg@0.1.15` bundle, captured in `jsssg/tests/golden/` (see its README for capture and diff commands).

**Consumer linking**: `docs` and `example` depend on `jsssg: workspace:*`, so they always link the local package. pnpm only creates the `jsssg` bin link if the bin target exists at install time.

## Architecture

`jsssg` is a CLI (`jsssg/src/index.js` is the bin entry) bundled by esbuild into a single file with `esbuild` and `sharp` left external. The `.js` files in `src/` contain JSX — the build uses `--loader:.js=jsx`.

### Entry point and module-level state

`index.js` parses CLI args and `config.json` (from the *consumer site's* cwd, merged over defaults in `config.js` via `mergeDeep`) and exports them as module-level `args` and `config`. Many modules import `{ args }` from `./index.js` — there is intentional circular-import/global state here; the config/args are effectively globals.

CLI flags (parsed in `args.js`, dashes stripped): `--serve`, `--watch`, `--verbose`, `--clean`, `--images`, `--port=NNNN`.

### Build pipeline (`build.js`)

1. Recursively read the content dir (`config.in`, default `content`), skipping the ignore dir (default `drafts`).
2. `process-file.js`: `.md`/`.mdx` files get frontmatter parsed (YAML, `frontmatter.js`) and output paths computed (`buildPagePaths` in `io.js`, honoring `permalink` frontmatter); every other file type is copied to the output verbatim.
3. `templates.js` loads templates from the templates dir: plain `.js` templates are function components imported directly; `.jsx` templates are transpiled on the fly by esbuild to a temp `.js` file next to the source, imported, then deleted (`jsx.js`). `.jsx` templates are keyed by **filename**; vanilla `.js` templates by their default export's **function name** (non-function default exports are ignored).
4. `parse-site-data.js` builds the `site` object passed to every template: `config.data` spread in, plus `allPages`, `pages` (frontmatter `excludeFromCollections: true`), `posts` (everything else), and `collections` grouped by the frontmatter keys in `config.collections` (default `["categories", "tags"]`), sorted by `date` frontmatter descending.
5. `handle-markdown.js` renders each page: `.md` via markdown-it (`markdown.js`), `.mdx` via `@mdx-js/runtime` + `renderToStaticMarkup` with all JSX templates available as MDX components and `{ page, site }` in scope. The page template is chosen by frontmatter `layout` (falling back to a template named `Main`, then a built-in default in `src/defaults/`). Pagination comes from `pagination.js`.
6. Optional post-steps driven by config: RSS (`rss.js`), sitemap (`sitemap.js`), search index JSON (`search.js`), public-file copy, and SCSS compilation via sass + postcss (`sass.js`, only files not starting with `_`).
7. Image optimisation (`images.js`, sharp) runs only with the `--images` flag, separate from the main build.

### Consumer site shape

A site using jsssg is a directory with a `config.json` (see `example/config.json` for the minimal shape, `docs/config.json` for one using `styles`), a content dir of markdown/MDX, and a templates dir of JS/JSX components. Site-wide values live under `config.data` and surface on the `site` object in templates.
