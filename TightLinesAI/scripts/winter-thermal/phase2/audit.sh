#!/bin/bash
set -eo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d "${TMPDIR:-/tmp}/finfindr-phase2.XXXXXXXX")
echo "Output directory $out"
flags=(--cached-only --no-lock)
map=--import-map=phase2/overlay.json
deno test "${flags[@]}" "$map" phase2/checks.ts
for model in baseline candidate phase2; do
  options=()
  if [[ $model == candidate ]]; then options=(--import-map=candidate.import-map.json); fi
  if [[ $model == phase2 ]]; then options=("$map"); fi
  for elevation in archive no-elevation; do
    deno run "${flags[@]}" "${options[@]}" --allow-read=weather.json.gz replay.ts "--$elevation" > "$out/$elevation-$model.json"
  done
done
python3 compare.py "$out" > "$out/phase1.md"
python3 phase2/compare_three.py "$out" > "$out/summary.md"
deno run "${flags[@]}" "$map" --allow-read=../../docs/audits/river-run-st-joseph-winter-steelhead-activity-review-100.csv phase2/station.ts >> "$out/summary.md"
cat "$out/summary.md"
