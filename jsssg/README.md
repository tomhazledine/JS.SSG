# JS.SSG

An opinionated static site generator: Markdown and MDX content, JSX (or TSX) templates, plain HTML out. No framework code is shipped to your visitors.

> **Upgrading from 0.1.x?** JS.SSG 2 changes templates, MDX syntax (MDX 1 → 3) and some output. Follow the [upgrade guide](https://jsssg.org/migrating-from-v1/). Sites that depend on `jsssg@^0.1.15` keep installing 0.1.x until you choose to upgrade.

## Quick start

Needs Node 24 or later.

```sh
npm install jsssg
npx jsssg                    # content/ → build/
npx jsssg --serve --watch    # preview at http://localhost:8080, rebuilding on save
```

- **Content:** `.md` and `.mdx` files in `content/`, each with a `title` in its frontmatter.
- **Templates:** `.jsx`/`.tsx` components in `templates/`, rendered to HTML with Preact (bundled; no need to install React or Preact).
- **Included:** an RSS feed, a sitemap and a search index; plain CSS bundled and minified with esbuild, Sass opt-in; optional image resizing.
- **Config:** optional, in `jsssg.config.js` or `jsssg.config.ts`.

## Docs

Full docs at [jsssg.org](https://jsssg.org/).
