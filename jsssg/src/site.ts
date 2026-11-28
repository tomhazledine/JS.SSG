import type { Config } from "./config.ts";
import type { Collections, Page, Pagination, PaginationLinks, Site } from "./types.ts";

const dateValue = (page: Page): number | null => {
    const { date } = page.frontmatter;
    if (date === undefined || date === null || date === "") return null;
    const value = parseInt(String(date).replace(/-/g, ""), 10);
    return Number.isNaN(value) ? null : value;
};

/** Newest first. Pages without a usable `date` sort last, keeping file order. */
export const byDateDescending = (a: Page, b: Page): number => {
    const [left, right] = [dateValue(a), dateValue(b)];
    if (left === null || right === null) return (left === null ? 1 : 0) - (right === null ? 1 : 0);
    return right - left;
};

const valuesOf = (page: Page, key: string): Array<string | number> =>
    [page.frontmatter[key]]
        .flat()
        .filter((value): value is string | number => Boolean(value));

const buildCollections = (keys: string[], pages: Page[]): Collections => {
    const collectionKeys: Collections["keys"] = {};
    const collectionPages: Collections["pages"] = {};

    for (const key of keys) {
        const groups = new Map<string | number, Page[]>();
        for (const page of pages) {
            if (page.frontmatter.excludeFromCollections) continue;
            for (const value of valuesOf(page, key)) {
                if (!groups.has(value)) groups.set(value, []);
                groups.get(value)!.push(page);
            }
        }
        collectionKeys[key] = [...groups.keys()];
        collectionPages[key] = Object.fromEntries(
            [...groups].map(([value, members]) => [value, members.sort(byDateDescending)])
        );
    }

    return { keys: collectionKeys, pages: collectionPages };
};

export const buildSite = (config: Config, pages: Page[]): Site => {
    const posts = pages.filter(page => !page.frontmatter.excludeFromCollections);
    return {
        ...config.data,
        allPages: pages,
        pages: pages.filter(page => page.frontmatter.excludeFromCollections),
        posts,
        collections: buildCollections(config.collections, pages)
    };
};

type Sequence = { pages: Page[]; positions: Map<string, number> };

const sequenceOf = (pages: Page[]): Sequence => {
    const dated = pages.filter(page => dateValue(page) !== null).sort(byDateDescending);
    return { pages: dated, positions: new Map(dated.map((page, index) => [page.url, index])) };
};

const linksIn = ({ pages, positions }: Sequence, page: Page): PaginationLinks => {
    const position = positions.get(page.url);
    if (position === undefined) return { next: false, prev: false };
    return { next: pages[position - 1] ?? false, prev: pages[position + 1] ?? false };
};

/**
 * Precomputes the dated sequences once per build, so each page's pagination
 * is a lookup rather than a scan.
 */
export const paginator = (site: Site): ((page: Page) => Pagination) => {
    const all = sequenceOf(site.posts);
    const sequences = new Map<string, Sequence>();
    const sequenceFor = (key: string, value: string | number) => {
        const id = JSON.stringify([key, value]);
        if (!sequences.has(id)) sequences.set(id, sequenceOf(site.collections.pages[key]?.[value] ?? []));
        return sequences.get(id)!;
    };

    return page => {
        if (dateValue(page) === null) return false;
        const pagination: Exclude<Pagination, false> = { all: linksIn(all, page) };
        for (const key of Object.keys(site.collections.keys)) {
            const values = valuesOf(page, key);
            if (!values.length) continue;
            pagination[key] = Object.fromEntries(
                values.map(value => [value, linksIn(sequenceFor(key, value), page)])
            );
        }
        return pagination;
    };
};
