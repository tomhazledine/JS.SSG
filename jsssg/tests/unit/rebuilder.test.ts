import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRebuilder } from "../../src/watch/index.ts";

// A build whose completion each test controls.
const controlledRun = () => {
    const log: string[] = [];
    const finishers: (() => void)[] = [];
    let active = 0;
    let maxActive = 0;
    const run = () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        log.push("start");
        return new Promise<void>(resolve =>
            finishers.push(() => {
                active -= 1;
                log.push("end");
                resolve();
            })
        );
    };
    const finish = async () => {
        finishers.shift()?.();
        await vi.advanceTimersByTimeAsync(0);
    };
    return { run, finish, log, maxActive: () => maxActive };
};

describe("createRebuilder", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("coalesces triggers within the debounce window into one build", async () => {
        const build = controlledRun();
        const rebuilder = createRebuilder(build.run, { delay: 100 });
        rebuilder.trigger();
        await vi.advanceTimersByTimeAsync(50);
        rebuilder.trigger();
        await vi.advanceTimersByTimeAsync(99);
        expect(build.log).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(build.log).toEqual(["start"]);
        await build.finish();
        expect(build.log).toEqual(["start", "end"]);
    });

    it("never overlaps builds and queues exactly one follow-up", async () => {
        const build = controlledRun();
        const rebuilder = createRebuilder(build.run, { delay: 10 });
        rebuilder.trigger();
        await vi.advanceTimersByTimeAsync(10);
        for (let i = 0; i < 5; i++) {
            rebuilder.trigger();
            await vi.advanceTimersByTimeAsync(10);
        }
        expect(build.log).toEqual(["start"]);
        await build.finish();
        expect(build.log).toEqual(["start", "end", "start"]);
        await build.finish();
        await vi.advanceTimersByTimeAsync(100);
        expect(build.log).toEqual(["start", "end", "start", "end"]);
        expect(build.maxActive()).toBe(1);
    });

    it("keeps going after a failed build", async () => {
        let calls = 0;
        const rebuilder = createRebuilder(
            async () => {
                calls += 1;
                if (calls === 1) throw new Error("boom");
            },
            { delay: 10 }
        );
        rebuilder.trigger();
        await vi.advanceTimersByTimeAsync(10);
        rebuilder.trigger();
        await vi.advanceTimersByTimeAsync(10);
        expect(calls).toBe(2);
    });

    it("idle() waits for scheduled and running builds", async () => {
        const build = controlledRun();
        const rebuilder = createRebuilder(build.run, { delay: 10 });
        let idle = false;
        rebuilder.trigger();
        void rebuilder.idle().then(() => (idle = true));
        await vi.advanceTimersByTimeAsync(10);
        expect(idle).toBe(false);
        await build.finish();
        expect(idle).toBe(true);
    });

    it("close() cancels a scheduled build", async () => {
        const build = controlledRun();
        const rebuilder = createRebuilder(build.run, { delay: 10 });
        rebuilder.trigger();
        rebuilder.close();
        await vi.advanceTimersByTimeAsync(100);
        expect(build.log).toEqual([]);
    });
});
