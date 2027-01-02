# JS.SSG

An opinionated static site generator: Markdown and MDX content, JSX (or TSX) templates, plain HTML out. No framework code is shipped to your visitors.

- **Docs:** [jsssg.org](https://jsssg.org/)
- **npm:** [`jsssg`](https://www.npmjs.com/package/jsssg)
- **Upgrading from 0.1.x?** Follow the [upgrade guide](https://jsssg.org/migrating-from-v1/).

```sh
npm install jsssg
npx jsssg                    # content/ → build/
npx jsssg --serve --watch    # preview at http://localhost:8080, rebuilding on save
```

## This repo

A pnpm workspace with three packages:

- `jsssg/`: the generator itself, TypeScript in `jsssg/src/`, published to npm.
- `docs/`: the documentation site, [jsssg.org](https://jsssg.org/), built with jsssg.
- `example/`: a small demo site, also built with jsssg.

Both sites use the local package (`workspace:*`), so they're a working test of it.

## Development

Needs Node 24 or later and pnpm (the version is pinned in `package.json`; `corepack enable` picks it up).

```sh
pnpm install
pnpm build            # compile jsssg/src → jsssg/dist
pnpm dev              # compile in watch mode
pnpm test             # all tests, including building docs and example
pnpm typecheck
pnpm docs:dev         # serve the docs site with watch
pnpm example:dev      # serve the example site with watch
```

`SPEC.md` describes how v2 behaves and `PLAN.md` tracks the work.
