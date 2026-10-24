#!/usr/bin/env bash
# Build a site with jsssg v1 in an isolated copy and save the output.
#
# usage: capture-v1.sh <site-dir> <out-dir> <node_modules-dir> [jsssg flags...]
#
# <node_modules-dir> must contain jsssg@0.1.15 plus anything the site's
# templates import. The copy keeps v1's temp template files and output out of
# the real site directory.
set -euo pipefail

site=$(cd "$1" && pwd)
out=$2
modules=$(cd "$3" && pwd)
shift 3

version=$(node -p "require('$modules/jsssg/package.json').version")
if [ "$version" != "0.1.15" ]; then
    echo "expected jsssg@0.1.15 in $modules, found $version" >&2
    exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

rsync -a --exclude build --exclude node_modules --exclude .git --exclude .v1-golden "$site/" "$work/site/"
ln -s "$modules" "$work/site/node_modules"

outDir=$(cd "$work/site" && node -e "const c=JSON.parse(require('fs').readFileSync('config.json','utf8'));console.log(c.out||'build')")

(cd "$work/site" && node "$modules/jsssg/build/index.js" "$@") 2>&1 | tee "$work/log"

# v1 swallows template and MDX component failures and falls back to its
# default layout, which would bake broken pages into the fixtures.
if grep -qE "Problem reading temporary template|was not imported, exported, or provided|Error \[" "$work/log"; then
    echo "v1 reported template/render errors; refusing to capture" >&2
    exit 1
fi

rm -rf "$out"
mkdir -p "$(dirname "$out")"
cp -R "$work/site/$outDir" "$out"
echo "captured $(find "$out" -type f | wc -l | tr -d ' ') files → $out"
