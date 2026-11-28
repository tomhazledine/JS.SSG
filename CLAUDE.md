# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

JS.SSG (`jsssg`) — an opinionated static site generator published to npm. pnpm workspaces monorepo (`pnpm-workspace.yaml`):

- `jsssg/` — the SSG itself. TypeScript source in `jsssg/src/` (tsc → `dist/`)
- `docs/` — documentation site (jsssg.org), built *with* jsssg
- `example/` — test/demo site, also built with jsssg

**The `v2` branch is mid-rewrite** — see `SPEC.md` (the contract) and `PLAN.md` (task order and status). Every v1 module has been ported; v1 survives only in git history and as the golden fixtures. **Defaults over parity** (SPEC §2.1, PLAN principle 8): content must keep working, but output follows the tools' defaults; matching v1's output is never a reason on its own to keep a quirk.

## Commands

All commands run from the repo root via workspace scripts:

```sh
pnpm build            # tsc-compile jsssg/src → jsssg/dist
pnpm dev              # tsc --watch
pnpm test             # vitest (all tests)
pnpm test:unit        # vitest, unit tests only
pnpm test:golden      # build docs + example, diff against v1 fixtures (tests/golden/accepted.json)
pnpm typecheck        # tsc over src/ and tests/ (Vitest doesn't typecheck)
pnpm docs:build       # build the docs site
pnpm example:build    # build the example site
pnpm release          # typecheck + test, then publish jsssg to npm under `next` (bump jsssg/package.json first)
pnpm clean            # remove node_modules and build outputs
```

Formatting follows `.prettierrc` (4-space indent, no trailing commas, `arrowParens: "avoid"`). TypeScript is strict and erasable-syntax-only; relative imports use `.ts` extensions (rewritten to `.js` by `tsc`).

**Testing anything that goes through the module loader** (`src/loader/`): Vitest's module runner bypasses Node's `registerHooks`, so those tests run scenarios in a child `node` process via `tests/support/node-script.ts`, importing `src/` directly (Node 24 runs the erasable-syntax TS as-is).

**v1 no longer builds in-repo** (see branch rules in `PLAN.md`): the yarn → pnpm switch re-resolved dependencies (`pnpm import` ignores yarn.lock versions), and v1's esbuild bundle breaks on the newer `browserslist`. The v1 reference is the published `jsssg@0.1.15` bundle, captured in `jsssg/tests/golden/` (see its README for capture and diff commands).

**Consumer linking**: `docs` and `example` depend on `jsssg: workspace:*`, so they always link the local package. pnpm only creates the `jsssg` bin link if the bin target exists at install time.

## Architecture

`build(options)` in `src/build.ts` is the core API; `src/cli.ts` parses flags (`node:util` `parseArgs`, strict), loads the config file (`src/config-file.ts`: `jsssg.config.ts` → `.js` → deprecated `config.json`), and calls it. No module-level state: config and paths travel in a context object. The one exception is the active Markdown pipeline that `markdown()` reads (SPEC §2.6).

### Build pipeline (`src/build.ts`)

1. Scan the content dir (`content/scan.ts`), skipping the ignore dir by path segment. `.md`/`.mdx` files get frontmatter (`content/frontmatter.ts`, fails loudly) and URLs/output paths (`content/paths.ts`); everything else is copied verbatim.
2. Load templates (`render/templates.ts`): every `.jsx`/`.tsx` under the templates dir not starting with `_`, keyed by filename, default export. User files are real ESM, transpiled by the `node:module` hook in `loader/` (esbuild); watch rebuilds cache-bust with a generation query string.
3. Build the `site` object and pagination (`site.ts`).
4. Render each page once: `.md` through the unified pipeline (`render/markdown.ts`), `.mdx` compiled by `@mdx-js/mdx` with the same plugins (`loader/mdx.ts`, precompiled async before import), then the layout (`render/page.tsx`, Preact). Errors are collected per page; nothing is written unless everything succeeds.
5. Feed, sitemap and search index from the single render (`outputs/`, SPEC §2.7); stylesheets via esbuild, with Sass from the site's own deps (`assets/styles.ts`); public files copied; `--images` via sharp/svgo (`assets/images.ts`); `--clean` empties the output dir first (`clean.ts`).

Dev loop: `server/` (zero-dep static server), `watch/` (`fs.watch` recursive, debounced serialized rebuilds), `keys.ts` (`q` to quit).

### Consumer site shape

A site using jsssg is a directory with a config file (`jsssg.config.ts`/`.js`, or the deprecated `config.json`; see `example/` for the minimal shape, `docs/` for one using `styles`), a content dir of Markdown/MDX, and a templates dir of JSX/TSX components. Site-wide values live under `config.data` and surface on the `site` object in templates.
