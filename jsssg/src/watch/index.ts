import { existsSync, watch, type FSWatcher } from "node:fs";
import path from "node:path";

export type Rebuilder = {
    /** Schedule a rebuild; calls within `delay` of each other coalesce. */
    trigger: () => void;
    /** Resolves once no rebuild is scheduled or running. */
    idle: () => Promise<void>;
    /** Cancel any scheduled (not yet running) rebuild. */
    close: () => void;
};

/**
 * Debounces and serializes `run`: builds never overlap. A trigger that
 * arrives mid-build queues exactly one follow-up build, however many
 * triggers arrive meanwhile. `run` must handle its own errors.
 */
export const createRebuilder = (run: () => Promise<void>, { delay = 100 } = {}): Rebuilder => {
    let timer: NodeJS.Timeout | undefined;
    let running: Promise<void> | undefined;
    let queued = false;
    let waiters: (() => void)[] = [];

    const settle = () => {
        if (timer || running || queued) return;
        for (const resolve of waiters) resolve();
        waiters = [];
    };

    const start = (): void => {
        running = run()
            .catch(() => {})
            .finally(() => {
                running = undefined;
                if (queued) {
                    queued = false;
                    start();
                } else {
                    settle();
                }
            });
    };

    return {
        trigger: () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                timer = undefined;
                if (running) queued = true;
                else start();
            }, delay);
        },
        idle: () => new Promise(resolve => {
            waiters.push(resolve);
            settle();
        }),
        close: () => {
            clearTimeout(timer);
            timer = undefined;
            queued = false;
            settle();
        }
    };
};

/**
 * Watches each existing dir recursively and reports changed files as
 * absolute paths. Changes under any `ignore` dir (the build output, if it
 * sits inside a watched dir) are dropped so a build can't trigger itself.
 */
export const watchDirs = (
    dirs: string[],
    onChange: (file: string) => void,
    { ignore = [] }: { ignore?: string[] } = {}
): { dirs: string[]; close: () => void } => {
    const inside = (file: string, dir: string) => file === dir || file.startsWith(dir + path.sep);
    const watched = [...new Set(dirs.map(dir => path.resolve(dir)))].filter(dir => existsSync(dir));
    const watchers: FSWatcher[] = watched.map(dir =>
        watch(dir, { recursive: true }, (_event, filename) => {
            const file = filename ? path.join(dir, filename) : dir;
            if (ignore.some(ignored => inside(file, path.resolve(ignored)))) return;
            onChange(file);
        })
    );
    return {
        dirs: watched,
        close: () => {
            for (const watcher of watchers) watcher.close();
        }
    };
};
