import { execFileSync } from "node:child_process";

type KeyInput = NodeJS.ReadableStream & {
    isTTY?: boolean;
    setRawMode?: (mode: boolean) => unknown;
};

const QUIT_KEYS = new Set([
    "q",
    "Q",
    "\x1b", // Esc on its own; arrow keys etc. arrive as longer sequences
    "\x03" // Ctrl-C: raw mode turns it into a key instead of SIGINT
]);
const SUSPEND = "\x1a"; // Ctrl-Z

/**
 * Whether this process owns the terminal. Raw mode or reading stdin from a
 * background job (`jsssg --serve --watch &`) gets the job stopped by the
 * terminal, and Node can't ask directly, so ask `ps`.
 */
const isForeground = (): boolean => {
    if (process.platform === "win32") return true;
    try {
        const [terminalGroup, ownGroup] = execFileSync(
            "ps",
            ["-o", "tpgid=", "-o", "pgid=", "-p", String(process.pid)],
            { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
        )
            .trim()
            .split(/\s+/);
        return terminalGroup !== undefined && terminalGroup === ownGroup;
    } catch {
        return false;
    }
};

export type QuitKeys = {
    /** Whether the keys are live right now (false for a background job). */
    active: () => boolean;
    /** Stop listening and restore the terminal. */
    stop: () => void;
};

/**
 * Lets a dev session be stopped with q or Esc. Needs raw mode, so only
 * applies while `input` is a terminal and this is the foreground job.
 * Returns undefined if `input` isn't a terminal.
 */
export const listenForQuitKeys = (
    quit: () => void,
    { input = process.stdin as KeyInput, foreground = isForeground } = {}
): QuitKeys | undefined => {
    const { setRawMode } = input;
    if (!input.isTTY || !setRawMode) return undefined;

    let active = false;
    const setActive = (on: boolean) => {
        if (on === active) return;
        active = on;
        setRawMode.call(input, on);
        // A data listener alone switches the stream to flowing mode and
        // reads stdin, so it's only attached while active.
        if (on) {
            input.on("data", onData);
            input.resume();
        } else {
            input.off("data", onData);
            input.pause();
        }
    };

    const onData = (chunk: Buffer | string) => {
        const key = chunk.toString();
        if (QUIT_KEYS.has(key)) {
            quit();
        } else if (key === SUSPEND && process.platform !== "win32") {
            // Raw mode swallows Ctrl-Z, so suspend the whole foreground job
            // by hand, as the terminal would.
            setActive(false);
            process.kill(0, "SIGTSTP");
        }
    };
    // `fg` and `bg` of a stopped job send SIGCONT; only take the keys back
    // in the foreground. (zsh's `fg` of a job already running in the
    // background sends nothing, so keys stay off; Ctrl-C still works then.)
    const onContinue = () => setActive(foreground());

    process.on("SIGCONT", onContinue);
    setActive(foreground());

    return {
        active: () => active,
        stop: () => {
            process.off("SIGCONT", onContinue);
            setActive(false);
        }
    };
};
