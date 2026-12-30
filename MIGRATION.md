# Migrating from jsssg v1 to v2

v2 keeps your **content** working: Markdown and MDX files, frontmatter, URLs and config keys mean what they did, apart from the deliberate fixes listed below. What changes is the **template** layer, MDX syntax (v1 used MDX 1; v2 uses MDX 3), and some of the **output**: v2 takes the default output of the tools it's built on rather than copying v1's quirks, so expect differences in Markdown markup, CSS, and the feed, sitemap and search files.

The worked examples come from this repo's `docs/` and `example/` sites, which were migrated this way.

## Checklist

1. Use Node 24 or later, install `jsssg@2`, and remove `react`/`react-dom` if nothing else needs them ([Before you start](#before-you-start)).
2. Rename imports of `.jsx` templates from `./X.js` to `./X.jsx` ([Templates](#import-other-templates-by-their-real-filename)).
3. Rewrite any string-returning `.js` templates as JSX ([Vanilla `.js` string templates](#vanilla-js-string-templates--jsx)); make sure every template default-exports a component, and prefix `.jsx` helpers with `_`.
4. Fix MDX files that fail to compile: braces, unclosed tags, template-language leftovers ([MDX content](#mdx-content-mdx-1--mdx-3)). Build errors give the file, line and column.
5. Using Sass? `npm install --save-dev sass` ([Stylesheets](#stylesheets)).
6. Move `config.json` to `jsssg.config.js` ([Config](#config)).
7. Restyle footnotes and add an `sr-only` rule ([Footnotes](#footnotes)); rewrite `{.class}` attributes and implicit figures as HTML ([No attribute syntax or implicit figures](#no-attribute-syntax-or-implicit-figures)).
8. Add `sitemap: false` to pages that shouldn't be indexed ([Feed, sitemap and search](#feed-sitemap-and-search)).
9. Build, diff against your v1 output, and check the differences against this guide.

## Before you start

- **Node 24 or later.**
- **Install `jsssg@2`** (during the release candidates: `npm install jsssg@next`). You no longer need `react` or `react-dom`: v2 renders with Preact and provides it to your templates. Remove them unless something else in your site uses them.
- **Keep your v1 output for comparison.** Build once with v1 and keep the output folder. After migrating, diff it against the v2 output so you can see what changed.

## Templates

### Import other templates by their real filename

v1 wrote a temporary `.js` copy beside each `.jsx` template, so templates imported each other with `.js` extensions. v2 writes no temporary files, so imports must name the real file:

```diff
- import Wrapper from "./Wrapper.js";
+ import Wrapper from "./Wrapper.jsx";
```

Plain `.js`/`.ts` helper modules keep their extensions. Only imports of `.jsx`/`.tsx` files change.

### Which files are templates

Every `.jsx`/`.tsx` file under your templates folder, at any depth, is a template named after its filename (`layouts/Article.jsx` is the layout `Article`). Each template must **default-export** a component.

- **Helpers that aren't templates**: plain `.js`/`.ts` files are never templates. For a `.jsx`/`.tsx` helper that shouldn't be a template, start its name, or a folder above it, with `_` (`_formatDate.tsx`, `_utils/Thing.jsx`), the same convention as stylesheet partials.
- **Duplicate names fail the build.** v1 silently let the last one win.
- **A template without a default-exported component fails the build**, suggesting the `_` prefix if the file is a helper.

### `jsssg` exports

`import { markdown, version } from "jsssg"` keeps working, and `jsssg` now also exports TypeScript types for templates (`PageProps`, `Site`, `Page`, `Pagination`, `Config`). v1's undocumented `mdx`, `args` and `config` exports are gone.

### Vanilla `.js` string templates → JSX

v2 drops v1's string-returning `.js` templates. Rewrite them as JSX components. The rendered page body arrives as an HTML string in `content`; inject it with `dangerouslySetInnerHTML`:

```js
// v1: templates/Post.js
const Post = ({ content, page }) => `<!doctype html>
<html lang="en">
    <body>
        <h1>${page.title}</h1>
        ${content}
    </body>
</html>`;
export default Post;
```

```jsx
// v2: templates/Post.jsx
const Post = ({ content, page }) => (
    <html lang="en">
        <body>
            <h1>{page.title}</h1>
            <div dangerouslySetInnerHTML={{ __html: content }} />
        </body>
    </html>
);
export default Post;
```

v2 adds `<!DOCTYPE html>` for you.

**Output difference:** JSX can only inject raw HTML through an element, so the body now sits inside a `<div>`. If the content is the element's only child, inject it into that element directly instead (`<main dangerouslySetInnerHTML={{ __html: content }} />`) to avoid the extra wrapper.

### React → Preact

Templates render with Preact, through jsssg's own copy, so you don't install it. React-style JSX (`className`, `htmlFor`, `style={{ … }}`) keeps working. Things to check:

- Imports from `react` (hooks, `Fragment`, etc.) should come from `preact` or `preact/hooks`.
- **Boolean attributes set to `""`.** React treats `required=""` (and `disabled=""`, `checked=""`, …) as false and drops the attribute. Preact keeps it, so the attribute takes effect. Write `required` (or `required={true}`) if you mean it, and remove it if you don't.
- Other differences you may see when comparing with v1 are cosmetic: style attributes gain a trailing `;` (`style="color:red;"`).

## MDX content (MDX 1 → MDX 3)

v1 used MDX 1. v2 uses MDX 3, which is stricter and treats some syntax differently. `page` and `site` still work as bare identifiers (`{page.frontmatter.title}`, `{site.url}`), and every template is still available as a component.

### Component children are parsed Markdown

MDX 1 passed the text inside a component to it as a **raw string**, so components often ran `markdown(children)`. MDX 3 parses that text as Markdown first and passes rendered elements, so `markdown(children)` now fails with "Input data should be a String".

Render `children` directly. Only call `markdown()` when it really is a string, as it is for expression children like `{'…'}`:

```diff
- <div dangerouslySetInnerHTML={{ __html: markdown(children) }} />
+ {typeof children === "string" ? (
+     <div dangerouslySetInnerHTML={{ __html: markdown(children) }} />
+ ) : (
+     <div>{children}</div>
+ )}
```

Components that call `markdown()` on **props** (`<Callout message="*hi*" />`) or on frontmatter values need no change.

### `import` works in MDX

v1 only let MDX use templates. MDX files can now also `import` components, data and npm packages. Templates are still available without importing them.

### Braces in prose are expressions

MDX 1 printed `{…}` in a paragraph literally. In MDX 3 it is a JavaScript expression: `Posted {page.frontmatter.date}` now renders the date. Escape braces you want shown literally:

```diff
- Laboris {{new Date().getFullYear()}} consectetur {2 \* Math.PI}
+ Laboris \{\{new Date().getFullYear()\}\} consectetur \{2 \* Math.PI\}
```

Leftover template-language tags (`{% include … %}`, `{{ … }}`) in `.mdx` files now fail to compile. In v1 they showed up as literal text on the page, so they're worth removing anyway.

### Backslashes in JSX attribute strings are literal

MDX 1 processed escape sequences inside quoted attribute values, so `string="\\frac{a}{b}"` arrived as `\frac{a}{b}` and `alt="one\ntwo"` contained a newline. MDX 3 keeps quoted attribute values exactly as written. Use a JavaScript string expression when you need escapes:

```diff
- <Maths string="\\text{F1} = 2 \\times x" />
+ <Maths string={"\\text{F1} = 2 \\times x"} />
```

### Text on its own line inside an element becomes a paragraph

In MDX 3, text placed on its own line inside a JSX element is parsed as a block, so it gets wrapped in `<p>`:

```mdx
<figcaption>
    A caption
</figcaption>
```

renders `<figcaption><p>A caption</p></figcaption>`. Keep the text on the same line as the tags (`<figcaption>A caption</figcaption>`) to avoid the wrapper. Two cases look broken rather than just different, so check for them:

- **An explicit `<p>` with its text on separate lines** renders as `<p><p>…</p></p>`, which browsers split into an empty paragraph plus the real one. Drop the `<p>` tags and let MDX make the paragraph, or keep the text on the tag's line.
- **Text and elements on separate lines** each become their own block, so a caption written as `(`, `<a>…</a>`, `, 1979)` on three lines renders as three paragraphs. Put inline content on one line.

Relatedly, an element on its own line (e.g. a custom element like `<stacked-sparklines>`) is no longer wrapped in a `<p>`.

### GFM

Tables, footnotes and `~~strikethrough~~` keep working in MDX (v1's MDX 1 had them built in; v2 adds remark-gfm). Footnote markup changes, the same as in `.md` pages: see [Footnotes](#footnotes).

### HTML comments

`<!-- … -->` is invalid MDX 3, but v2 converts comments for you, and as in v1 they don't appear in the output. No change needed.

### Tabs in code blocks are kept

MDX 1 replaced each tab in a fenced code block with 4 spaces. MDX 3 keeps tabs as written, as `.md` pages always have. Browsers show a tab 8 characters wide unless told otherwise, so if your code samples use tabs, set the width you want:

```css
pre {
    tab-size: 4;
}
```

### Other MDX 3 syntax

Unclosed HTML tags (`<br>` → `<br />`), autolinks (`<https://…>` → `[…](https://…)`) and bare `<` in prose (`\<`) are errors in MDX 3. Build errors give the file, line and column.

## Behaviour fixes

These v1 behaviours change deliberately. Most only affect edge cases:

| v1 | v2 |
|----|----|
| `drafts` ignore matched any path containing the text (`my-drafts-post.md` was skipped) | Matches whole folder names only |
| Invalid frontmatter copied the raw `.md` to the output | Fails the build, naming the file |
| A page that failed to render left partial output and exited 0 | Every failure is reported, nothing is written, and the build exits non-zero |
| Frontmatter was read from before the first `---` anywhere in the file | Only recognised when the file starts with `---`; an empty block (`---` `---`) is fine, and Windows line endings work |
| `content/index/bar.md` became `/bar/` | Becomes `/index/bar/`; only a final `index` collapses |
| A `permalink` like `../x.html` wrote outside the output folder | Fails the build |
| A missing `layout` silently fell back to `Main` | Still falls back, with a warning |
| Sorting by `date` crashed on pages without one | Dateless pages sort last |
| A page outside a pagination sequence got the newest page as `prev` | Gets no links |
| `pagination.all` paged through standalone pages | Pages through `posts` |
| A tag used only on `excludeFromCollections` pages still appeared in `collections.keys`, with no pages | It doesn't appear |
| `--clean` crashed | Empties the output dir before writing (keeping `images/` unless `--images` is also given), only once the build has succeeded |

## Stylesheets

v1 ran every site's styles through Sass, autoprefixer and cssnano. v2 processes **plain CSS with esbuild** by default and makes **Sass opt-in**.

- **Entry points haven't changed.** Non-`_` files in your `styles` folder become `{appName.}name.css`; `_` files are partials.
- **Using `.scss`?** Add `sass` to your site's devDependencies (`pnpm add -D sass`). Without it, the build stops and tells you to. On pnpm 11, Sass's optional `@parcel/watcher` dependency has a build script that pnpm won't run unapproved, and it fails the install over it (on CI too). jsssg doesn't need it (it only powers Sass's own `--watch`), so deny it in `pnpm-workspace.yaml`: `allowBuilds: { '@parcel/watcher': false }`. Check the value pnpm writes there for you: it's a placeholder until you set it.
- **Plain `.css`**: local `@import`s are bundled, nesting and other modern syntax are lowered for older browsers, and the result is minified. Set `cssTarget` to change which browsers are targeted.
- **PostCSS, Tailwind, etc.**: use `transformStyles` in `jsssg.config.js`/`.ts` to run your own processing on each entry stylesheet, or set `styles: false` and have your own tool write into `public/`.
- **Expect different CSS bytes.** esbuild's minifier differs from cssnano (it keeps declaration order and doesn't merge rules), and it adds fewer vendor prefixes than autoprefixer did. Check the result visually.

## Images (`--images`)

Unchanged: originals plus `name-600.jpg`-style copies for each width, now configurable with `imageSizes`. SVGs are optimised with svgo 4, which drops a few legacy attributes (`enable-background`, `version`) that svgo 3 kept.

## Config

`config.json` keeps working, with a deprecation warning: Netlify mistakes a site with a `config.json` for a Hugo project. Move it to `jsssg.config.js` (or `jsssg.config.ts`), wrapping the same object in `export default`:

```js
// jsssg.config.js
export default {
    styles: "scss",
    data: {
        title: "My site",
        url: "https://example.com/"
    }
};
```

The keys and defaults are unchanged. A JS/TS config can also hold functions: `transformStyles` (see [Stylesheets](#stylesheets)) and Markdown plugins (see [Adding plugins](#adding-plugins)). If a site has more than one config file, v2 uses the first of `jsssg.config.ts`, `jsssg.config.js`, `config.json`, and warns about the others. Config is read once when jsssg starts, so restart `--watch` after editing it.

## Markdown: one pipeline for `.md` and `.mdx`

v1 rendered `.md` pages with markdown-it and `.mdx` pages with MDX, so the same Markdown came out differently depending on the file extension. v2 renders both, and the `markdown()` helper, with the same remark/rehype plugins: GFM (tables, footnotes, strikethrough, autolinks), definition lists, heading ids and code highlighting. Most `.md` pages come out the same. These are the changes:

### Footnotes

Footnotes use remark-gfm's markup everywhere (v1 had a different markup for `.md` and for `.mdx`):

```html
<p>Text<sup><a href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref aria-describedby="footnote-label">1</a></sup></p>
<section data-footnotes class="footnotes">
    <h2 class="sr-only" id="footnote-label">Footnotes</h2>
    <ol>
        <li id="user-content-fn-1"><p>The note. <a href="#user-content-fnref-1" data-footnote-backref class="data-footnote-backref" aria-label="Back to reference 1">↩</a></p></li>
    </ol>
</section>
```

If you style footnotes:

- `.footnote-ref` → `[data-footnote-ref]` (on the `<a>`; the `<sup>` has no class). The reference reads `1`, not `[1]`.
- `.footnote-backref` → `[data-footnote-backref]`.
- There's no `<hr>` (`.footnotes-sep`) before the footnotes any more.
- The section starts with a "Footnotes" heading for screen readers, with the class `sr-only`. **Add an `sr-only` rule** if your CSS doesn't have one, or the heading shows:

```css
.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}
```

`.footnotes`, the `<li>` ids and the links between them work as before, so scripts that find footnotes that way (e.g. to turn them into sidenotes) keep working.

### Heading ids

Headings in `.md` pages get ids from the same slugger as GitHub (and as `.mdx` already did), and lose `tabindex="-1"`. Most ids are unchanged; ones with punctuation change, e.g. `## 1. Microphones` was `#1%2E-microphones` and is now `#1-microphones`, and `## So what should I use?` is `#so-what-should-i-use` (was `…%3F`). Check links to headings within your site, such as a hand-written table of contents.

### Code blocks in `.md` are highlighted

As in `.mdx` (see [Code highlighting](#code-highlighting)). Set `markdown: { highlight: false }` to turn highlighting off.

### Strikethrough

`~~text~~` renders `<del>` (was `<s>`). A single `~text~` is strikethrough too, as on GitHub, so a literal tilde that has another one later in the paragraph (`~£85 … ~£350`) needs escaping: `\~£85`.

### No attribute syntax or implicit figures

Two markdown-it extensions are gone:

- **Attribute syntax** (`{.class}` after an element). Write the element as HTML instead: `---{.hr--bump}` → `<hr class="hr--bump" />`, and `![Alt](/a.png){.figure--left}` → `<figure class="figure--left"><img src="/a.png" alt="Alt" /></figure>`.
- **Implicit figures.** An image on a line of its own was wrapped in `<figure>`, with its alt text moved into a `<figcaption>` (leaving `alt` empty). It's now a plain `<img>` in a `<p>`, with its alt text kept. Write a `<figure>` in HTML where you want one, or add a plugin that does it (see below).

### Raw HTML

Raw HTML in `.md` still works. It's parsed properly now, so some markup markdown-it got wrong comes out right: an indented HTML block is no longer wrapped in a `<p>`, and stray closing tags are dropped.

### Adding plugins

Add remark and rehype plugins with the `markdown` config key. They apply to `.md`, `.mdx` and `markdown()`, after the defaults:

```json
{
    "markdown": {
        "remarkPlugins": ["remark-smartypants"],
        "rehypePlugins": [["rehype-external-links", { "target": "_blank" }]],
        "highlight": false
    }
}
```

Name a package (installed in your site) or `[name, options]`. In `jsssg.config.js`/`.ts` you can also pass plugin functions. Async plugins (such as Shiki) work in content, but not in `markdown()`, which runs while a template renders and reports an error if a plugin is async.

## Feed, sitemap and search

`rss`, `sitemap` and `search` work as before, and the files keep their names. Their output is fixed rather than copied from v1:

- **`feed.xml` and `sitemap.xml` are valid XML.** v1 put `<!DOCTYPE html>` at the top of both.
- **No doubled slashes** in URLs when `data.url` ends in `/` (v1 wrote `https://site.com//page/`).
- **Feed:** the same entries as before (dated posts with a body, newest first). Image `src`s are made absolute as well as link `href`s, so images show in feed readers. `<subtitle>` and `<author>` are only written when `data.summary`/`data.author` are set.
- **Sitemap: every page is listed**, apart from a `/404.html` page. v1 left out every `excludeFromCollections` page, including archive and landing pages. To keep a page out (a "thanks for signing up" page, say), add `sitemap: false` to its frontmatter. Undated pages no longer get the build date as `<lastmod>`.
- **Search: same shape** (your `searchFields`, `url`, and `content` as an array of sentences), so search UIs keep working. The text no longer runs words together where one element ends and the next starts (`Basic commandyarn jsssg` → `Basic command`, `yarn jsssg`).
- **`RSS` and `Sitemap` templates are no longer used.** In v1, a template with one of those names replaced the built-in feed or sitemap. If you had one, turn the output off (`rss: false`/`sitemap: false`) and generate your own.

## Code highlighting

Code blocks in `.md` and MDX are still highlighted with highlight.js class names (`hljs-keyword`, `hljs-string`, …), so existing highlight.js themes keep working. v2 uses a newer highlight.js, which marks a few tokens differently. The one seen across the reference sites: in `export default (…)`, `default` is now marked as a function name (`hljs-title function_`) instead of a keyword, so it takes your theme's function colour.

## CLI flags

The flags are unchanged (`--serve`, `--watch`, `--port=N`, `--verbose`, `--clean`, `--images`), but v2 reads them strictly. v1 removed every dash from each argument, so `-serve`, `--se-rve` and a bare `serve` all meant `--serve`, and a misspelt flag was silently ignored. v2 accepts only `--flag` and `--flag=value`, and an unknown flag stops with the list of valid ones. If your scripts use the documented `--flag` form, nothing changes. There's also a new `--help`.

## Dev server and watch mode

`--serve` and `--watch` work as before, with a few improvements:

- **Templates and public files are watched too** (v1 watched only content and stylesheets), and edits to a template, including one imported by another template, take effect without restarting.
- **A port that's in use isn't fatal.** The server moves to the next free port and says so.
- **A failed rebuild doesn't stop the server.** Errors are printed, and the next save rebuilds.
- **Stopping:** Ctrl-C, or `q` in the terminal. Either exits cleanly, so `pnpm` doesn't report a failed command.
- **No dependencies.** v1's `node-static` and `node-watch` are gone. Directory URLs serve `index.html`, and a site's own `404.html` is used for missing pages.
