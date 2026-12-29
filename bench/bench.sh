#!/bin/sh
# Compare the Blood implementation against the original Node/JS webxtract bundle
# on the same fixture corpus. Usage: sh bench/bench.sh [ITER]
set -eu
cd "$(dirname "$0")/.."
ITER=${1:-50}
FORMATS=${FORMATS:-text,markdown,html}
URL=${URL:-https://example.org/post/}
BIN=${BIN:-/tmp/webxtract-bench}

blood build webxtract.main -o "$BIN" >/dev/null
FILES=""
for f in fixtures/pages/*.html fixtures/site-index.html; do
  FILES="$FILES $f"
done

echo "== corpus: $(wc -c fixtures/pages/*.html fixtures/site-index.html | tail -1) =="
echo "== formats: $FORMATS =="
echo "-- original webxtract (Node) --"
node bench/orig.mjs "$ITER" "$FORMATS" "$URL" $FILES
echo "-- Blood webxtract --"
"$BIN" bench "$ITER" $FILES --formats "$FORMATS" --url "$URL"
