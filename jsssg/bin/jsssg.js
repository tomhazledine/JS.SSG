#!/usr/bin/env node
// Committed shim so pnpm can link the bin before dist/ has been built.
import "../dist/cli.js";
