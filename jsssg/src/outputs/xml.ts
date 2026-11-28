const ENTITIES: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
};

export const escapeXml = (value: string): string => value.replace(/[&<>"']/g, char => ENTITIES[char]!);

export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** `<name>text</name>`, or nothing when there's no text. */
export const textElement = (name: string, text: unknown): string =>
    text === undefined || text === null || text === "" ? "" : `<${name}>${escapeXml(String(text))}</${name}>`;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** A page's `date` as `YYYY-MM-DD`, or null if it has no usable one. */
export const pageDate = (date: unknown): string | null => {
    if (date instanceof Date) return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
    if (typeof date !== "string" || !YMD.test(date)) return null;
    return Number.isNaN(Date.parse(date)) ? null : date;
};
