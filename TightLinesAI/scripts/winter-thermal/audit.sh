#!/bin/bash
# Run from any directory. No credentials, writes to the repo or external calls.
set -eo pipefail
cd "$(dirname "$0")"
out=$(mktemp -d "${TMPDIR:-/tmp}/finfindr-thermal.XXXXXXXX")
echo "Audit files in $out"
flags=(--no-lock --cached-only)
for mode in baseline candidate; do
  map=()
  if [[ $mode == candidate ]]; then
    map=(--import-map=candidate.import-map.json)
  fi
  deno test "${flags[@]}" "${map[@]}" candidate.test.ts -- "$mode"
  for elevation in archive no-elevation; do
    deno run "${flags[@]}" --allow-read=weather.json.gz "${map[@]}" replay.ts "--$elevation" > "$out/$elevation-$mode.json"
  done
done
python3 compare.py "$out" | tee "$out/summary.md"
