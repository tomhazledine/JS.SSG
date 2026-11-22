import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";

import { listenForQuitKeys } from "../../src/keys.ts";

const fakeTerminal = ({ tty = true } = {}) => {
    const input = Object.assign(new PassThrough(), {
        isTTY: tty,
        rawModes: [] as boolean[],
        setRawMode(mode: boolean) {
            input.rawModes.push(mode);
            return input;
        }
    });
    return input;
};

const press = async (input: PassThrough, key: string) => {
    input.write(key);
    await new Promise(resolve => setImmediate(resolve));
};

describe("listenForQuitKeys", () => {
    it.each([
        ["q", "q"],
        ["Q", "Q"],
        ["Esc", "\x1b"],
        ["Ctrl-C", "\x03"]
    ])("quits on %s", async (_name, key) => {
        const input = fakeTerminal();
        const quit = vi.fn();
        const keys = listenForQuitKeys(quit, { input, foreground: () => true })!;
        expect(keys.active()).toBe(true);
        expect(input.rawModes).toEqual([true]);
        await press(input, key);
        expect(quit).toHaveBeenCalledOnce();
        keys.stop();
    });

    it("ignores other keys and escape sequences such as arrows", async () => {
        const input = fakeTerminal();
        const quit = vi.fn();
        const keys = listenForQuitKeys(quit, { input, foreground: () => true })!;
        for (const key of ["x", "\x1b[A", "\x1bq", "\r"]) await press(input, key);
        expect(quit).not.toHaveBeenCalled();
        keys.stop();
    });

    it("restores the terminal and stops reading on stop()", async () => {
        const input = fakeTerminal();
        const quit = vi.fn();
        listenForQuitKeys(quit, { input, foreground: () => true })!.stop();
        expect(input.rawModes).toEqual([true, false]);
        expect(input.listenerCount("data")).toBe(0);
        expect(input.isPaused()).toBe(true);
        await press(input, "q");
        expect(quit).not.toHaveBeenCalled();
    });

    it("does nothing when input isn't a terminal", () => {
        const input = fakeTerminal({ tty: false });
        expect(listenForQuitKeys(vi.fn(), { input, foreground: () => true })).toBeUndefined();
        expect(input.rawModes).toEqual([]);
    });

    it("leaves a background job's terminal alone until it's foregrounded", async () => {
        const input = fakeTerminal();
        const quit = vi.fn();
        let foreground = false;
        const keys = listenForQuitKeys(quit, { input, foreground: () => foreground })!;
        // No raw mode and no reading: either would get the job stopped.
        expect(keys.active()).toBe(false);
        expect(input.rawModes).toEqual([]);
        expect(input.listenerCount("data")).toBe(0);

        foreground = true;
        process.emit("SIGCONT", "SIGCONT");
        expect(keys.active()).toBe(true);
        await press(input, "q");
        expect(quit).toHaveBeenCalledOnce();
        keys.stop();
    });
});
