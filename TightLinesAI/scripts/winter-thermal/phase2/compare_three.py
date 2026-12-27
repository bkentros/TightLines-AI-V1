"""Produce the matched diagnostics, keeping catalog misses in the denominator."""
import csv
import json
from pathlib import Path
from statistics import mean
import sys

out = Path(sys.argv[1])
versions = ("baseline", "candidate", "phase2")


def check(condition, label):
    if not condition:
        raise ValueError(label)


def show(label, subset):
    def metric(fn):
        return " → ".join(str(fn([r[v] for r in subset])) for v in versions)
    avg = metric(lambda values: f"{mean(values) / 10:.2f}")
    good = metric(lambda values: sum(v >= 65 for v in values))
    prime = metric(lambda values: sum(v >= 80 for v in values))
    print(f"| {label} | {len(subset)} | {avg} | {good} | {prime} |")


def inspect(mode):
    models = [json.loads((out / f"{mode}-{v}.json").read_text()) for v in versions]
    check(all(len(m) == 4896 for m in models), "incomplete comparison")
    rows = []
    for group in zip(*models):
        a, b, c = group
        keys = ("site", "date", "context", "region", "high", "mean")
        row = {key: a[key] for key in keys}
        for version, obj in zip(versions, group):
            check(all(obj[key] == a[key] for key in keys), row)
            check(a["picks"].keys() == obj["picks"].keys(), row)
            value = obj["score"]
            check(isinstance(value, int) and 0 <= value <= 100, row)
            check(obj["band"] == ("Prime" if value >= 80 else "Good" if value >= 65
                                  else "Fair" if value >= 50 else "Poor" if value >= 35 else "Tough"), row)
            row[version] = value
        row.update(missing=0, matched=0, activity=0, selection=0, lead=0, since_phase1=0)
        for species in a["picks"]:
            old, first, new = [r["picks"][species] for r in group]
            if any(p[0] == "missing" for p in (old, first, new)):
                check(old == first == new, (row, species))
                row["missing"] += 1
                continue
            check(len(new) == 5 and len(set(new[1:])) == 4, (row, species))
            check(new[0] == ("active" if c["score"] >= 70 else "suppressed"
                             if c["score"] <= 35 else "neutral"), (row, species, new[0]))
            row["matched"] += 1
            row["activity"] += old[0] != new[0]
            row["selection"] += old[1:] != new[1:]
            row["lead"] += old[1::2] != new[1::2]
            row["since_phase1"] += first[1:] != new[1:]
        rows.append(row)
    with (out / f"three-{mode}.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    winter = [r for r in rows if r["date"][5:7] in ("12", "01", "02")]
    cold = [r for r in winter if r["high"] <= 32]
    check(len(winter) == 3258 and len(cold) == 1268, "winter coverage")
    check(max(r["phase2"] for r in cold) < 65, "unexpected all-day freeze result")
    check(any(r["candidate"] != r["phase2"] for r in winter), "overlay inactive")
    print("## " + ("Archive elevation" if mode == "archive" else "Elevation omitted"))
    print("\n| Reports | Count | Mean /10 | Good or better | Prime |")
    print("|---|---:|---:|---:|---:|")
    show("All dates", rows)
    show("December–February", winter)
    show("Winter high ≤32°F", cold)
    for kind in ("lake_pond", "river"):
        show("Winter " + kind.replace("_", "/"), [r for r in winter if r["context"] == kind])
    if mode == "archive":
        for month in ("11", "12", "01", "02", "03", "04"):
            show("Month " + month, [r for r in rows if r["date"][5:7] == month])
        for site in dict.fromkeys(r["site"] for r in winter):
            show(site + " winter", [r for r in winter if r["site"] == site])
    print()
    for tag, sample in (("All dates", rows), ("December–February", winter)):
        def count(key):
            return sum(r[key] for r in sample)
        print(f"{tag} included {count('matched'):,} matched Tackle Box requests and "
              f"{count('missing'):,} missing in all three versions. Compared with baseline, "
              f"{count('activity'):,} activity levels changed, {count('selection'):,} requests "
              f"changed at least one pick and {count('lead'):,} changed the lead lure or fly. "
              f"Compared with Phase 1, {count('since_phase1'):,} requests changed picks.\n")
    if mode == "archive":
        print("| Example | Water | Baseline | Phase 1 | Phase 2 |\n|---|---|---:|---:|---:|")
        for r in winter:
            if (r["site"], r["date"]) in {("Traverse City", "2024-02-07"),
                                           ("Traverse City", "2023-12-26"),
                                           ("Anchorage", "2025-02-16")}:
                print(f"| {r['site']} {r['date']} | {r['context']} | "
                      + " | ".join(f"{r[v]/10:.1f}" for v in versions) + " |")
        print()


print("# Phase 2 offline audit\n\nEach sequence shows baseline → Phase 1 → Phase 2. "
      "Good includes Prime. These are model outputs on archived weather. "
      "The two elevation views reuse the same dates.\n")
for scenario in ("archive", "no-elevation"):
    inspect(scenario)
