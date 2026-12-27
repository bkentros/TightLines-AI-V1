"""Compare matched replays. Fail on drift, newly missing picks or scoring increases."""
from collections import Counter
import csv
from hashlib import sha256
import json
from pathlib import Path
from statistics import mean
import sys

output = Path(sys.argv[1])
# Ordered site, date, context and raw score from the pre-change winter audit.
reference = "3b6206cbdee9027257ee95e1cdf9f9e60c825460dcb1362230f73e948715f76e"


def check(valid, reason):
    if not valid:
        raise ValueError(reason)


def report(label, rows):
    def metrics(field):
        scores = [r[field] for r in rows]
        return (mean(scores)/10, sum(v >= 65 for v in scores),
                sum(v >= 80 for v in scores), max(scores)/10)

    a, b = metrics("baseline"), metrics("candidate")
    print(f"| {label} | {len(rows)} | {a[0]:.2f} → {b[0]:.2f} | "
          f"{a[1]} → {b[1]} | {a[2]} → {b[2]} | {a[3]:.1f} → {b[3]:.1f} |")


def tackle(label, rows):
    counts = Counter()
    for row in rows:
        counts.update({key: row[key] for key in ("matched", "missing", "activity", "slots", "lead")})
    check(counts["slots"] > 0, "Tackle Box comparison inactive")
    print(f"\n{label} had {counts['matched']:,} matched Tackle Box requests and "
          f"{counts['missing']:,} unavailable in both runs. Activity changed in "
          f"{counts['activity']:,}, at least one selection in {counts['slots']:,} "
          f"and the lead lure or fly in {counts['lead']:,}.")


def compare(mode):
    a, b = [json.loads((output / f"{mode}-{model}.json").read_text())
            for model in ("baseline", "candidate")]
    check(len(a) == len(b) == 4896, "incomplete archive")
    if mode == "archive":
        ordered = "\n".join(f"{r['site']},{r['date']},{r['context']},{r['score']}" for r in a)
        check(sha256(ordered.encode()).hexdigest() == reference, "baseline changed")
    keys = set()
    rows = []
    gaps = Counter()
    for x, y in zip(a, b):
        key = tuple(x[k] for k in ("site", "date", "context"))
        check(key not in keys, key)
        keys.add(key)
        attrs = ("site", "date", "context", "region", "high", "mean", "prior7high")
        check(all(x[k] == y[k] for k in attrs), key)
        check(0 <= y["score"] <= x["score"] <= 100, key)
        check(x["picks"].keys() == y["picks"].keys(), key)
        row = {k: x[k] for k in attrs}
        row.update(baseline=x["score"], candidate=y["score"], matched=0, missing=0,
                   activity=0, slots=0, lead=0)
        for species, old in x["picks"].items():
            new = y["picks"][species]
            if "missing" in (old[0], new[0]):
                check(old == new, (key, species))
                gaps[(x["region"], x["context"], species)] += 1
                row["missing"] += 1
                continue
            check(len(old) == len(new) == 5, key)
            row["matched"] += 1
            row["activity"] += old[0] != new[0]
            row["slots"] += old[1:] != new[1:]
            row["lead"] += old[1::2] != new[1::2]
        rows.append(row)
    with (output / f"{mode}.csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    winter = [r for r in rows if r["date"][5:7] in ("12", "01", "02")]
    check(len(winter) == 3258, "incomplete winter")
    print("\n## " + ("Original archive elevation" if mode == "archive" else "Elevation omitted"))
    print("\n| Sample | Reports | Mean /10 | Good or higher | Prime | Maximum /10 |")
    print("|---|---:|---:|---:|---:|---:|")
    report("All dates", rows)
    report("December–February", winter)
    report("Winter highs ≤32°F", [r for r in winter if r["high"] <= 32])
    for context in ("lake_pond", "river"):
        report("Winter " + context, [r for r in winter if r["context"] == context])
    if mode == "archive":
        for site in dict.fromkeys(r["site"] for r in winter):
            report(site + " winter", [r for r in winter if r["site"] == site])
        for month in ("11", "12", "01", "02", "03", "04"):
            report("Month " + month, [r for r in rows if r["date"][5:7] == month])
    tackle("All dates", rows)
    tackle("December–February", winter)
    for (region, context, species), n in gaps.items():
        print(f"\nMissing in both runs for {region} {context} {species} on {n} dates.")


print("# Phase 1 replay results\n\nEach pair shows baseline → candidate. Good includes Prime.")
for mode in ("archive", "no-elevation"):
    compare(mode)
