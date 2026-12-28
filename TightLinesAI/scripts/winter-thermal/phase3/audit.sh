#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
out=$(mktemp -d "${TMPDIR:-/tmp}/ff-phase3.XXXXXXXX")
echo "Replay directory $out"
mkdir "$out/baseline"
git archive 25473115 supabase/functions/_shared | tar -x -C "$out/baseline"
mkdir -p "$out/baseline/scripts/winter-thermal/phase3"
cp scripts/winter-thermal/weather.json.gz "$out/baseline/scripts/winter-thermal/"
cp scripts/winter-thermal/phase3/{replay.ts,hold.gz} "$out/baseline/scripts/winter-thermal/phase3/"
for cohort in held replay no-elevation; do
  for rev in old new; do
    (
      if [[ $rev == old ]]; then cd "$out/baseline"; fi
      deno run --no-lock --cached-only --allow-read scripts/winter-thermal/phase3/replay.ts "--$cohort" > "$out/$cohort-$rev.json"
    )
  done
done
python3 scripts/winter-thermal/phase3/compare.py "$out"
