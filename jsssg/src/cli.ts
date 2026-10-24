import { version } from "./version.ts";

const args = process.argv.slice(2);

if (args.includes("--version")) {
    console.log(version);
} else {
    console.error(
        `jsssg ${version}: building sites is not implemented yet (v2 rewrite in progress)`
    );
    process.exitCode = 1;
}
