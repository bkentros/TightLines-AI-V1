"""Generate NOAA reach flow calibrations with Python 3.14 and NumPy.

Run with --write from any directory. Without --write, print the generated module.
The source is NOAA's NWM v3 CONUS retrospective channel streamflow archive.
"""

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from compression import zstd
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from urllib.request import urlopen

import numpy as np


ARCHIVE = "https://noaa-nwm-retrospective-3-0-pds.s3.amazonaws.com/CONUS/zarr/chrtout.zarr"
REACH_IDS = (12228511, 12228557)
START = datetime(2018, 1, 1, tzinfo=timezone.utc)
END = datetime(2023, 1, 1, tzinfo=timezone.utc)
EPOCH = datetime(1979, 2, 1, 1, tzinfo=timezone.utc)
CFS_PER_CUBIC_METER_PER_SECOND = 35.3146667215
OUTPUT = Path(__file__).resolve().parents[1] / (
    "supabase/functions/_shared/riverRunEngine/config/betsieNoaaBaseline.generated.ts"
)


def download(key):
    for attempt in range(3):
        try:
            with urlopen(f"{ARCHIVE}/{key}", timeout=45) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise


def load_flow(reach_ids):
    metadata = json.loads(download(".zmetadata"))["metadata"]
    array = metadata["streamflow/.zarray"]
    hours_per_chunk, reaches_per_chunk = array["chunks"]
    feature_ids = np.frombuffer(zstd.decompress(download("feature_id/0")), dtype="<i8")
    columns_by_chunk = defaultdict(list)
    for index, reach_id in enumerate(reach_ids):
        column = int(np.flatnonzero(feature_ids == reach_id).item())
        feature_chunk, local_column = divmod(column, reaches_per_chunk)
        columns_by_chunk[feature_chunk].append((index, local_column))
    # Include the preceding 26 hours for the first 24-hour comparison.
    start_hour = int((START - EPOCH).total_seconds() // 3600) - 26
    end_hour = int((END - EPOCH).total_seconds() // 3600)
    first_chunk = start_hour // hours_per_chunk

    def flow_chunk(task):
        time_chunk, feature_chunk = task
        selected_columns = columns_by_chunk[feature_chunk]
        raw = zstd.decompress(download(f"streamflow/{time_chunk}.{feature_chunk}"))
        block = np.frombuffer(raw, dtype=array["dtype"]).reshape(-1, reaches_per_chunk)
        start = max(start_hour, time_chunk * hours_per_chunk)
        end = min(end_hour, (time_chunk + 1) * hours_per_chunk)
        return (
            slice(start - start_hour, end - start_hour),
            [index for index, _ in selected_columns],
            block[start - time_chunk * hours_per_chunk:end - time_chunk * hours_per_chunk,
                  [column for _, column in selected_columns]],
        )

    flow = np.full((end_hour - start_hour, len(reach_ids)), np.nan)
    tasks = [(time_chunk, feature_chunk)
             for time_chunk in range(first_chunk, (end_hour - 1) // hours_per_chunk + 1)
             for feature_chunk in columns_by_chunk]
    with ThreadPoolExecutor(max_workers=8) as executor:
        for hours, indexes, block in executor.map(flow_chunk, tasks):
            flow[hours, indexes] = block
    assert np.all(flow >= 0)
    scale = metadata["streamflow/.zattrs"]["scale_factor"]
    return flow * scale * CFS_PER_CUBIC_METER_PER_SECOND


def calibration(flow, in_month, nearby_months):
    # Gauge Read compares the medians of two three-hour windows a day apart.
    windows = np.lib.stride_tricks.sliding_window_view(flow, 3)
    earlier = np.median(windows[:-24], axis=1)[in_month]
    recent = windows[24:][in_month]
    current = np.median(recent, axis=1)
    delta = np.abs(current - earlier)
    # Push uses the same four-hour medians as the gauged event scorer. A rolling
    # 24-hour reference keeps the CFS and percent cutoffs comparable across reaches.
    four_hour_medians = np.median(np.lib.stride_tricks.sliding_window_view(flow, 4), axis=1)
    push_earlier = four_hour_medians[:-24]
    gains = four_hour_medians[24:] - push_earlier
    rises = (gains > 0) & (push_earlier > 0)
    positive = rises & in_month[1:]
    if positive.sum() < 50:
        # Slow or regulated reaches may have few rising hours in one month.
        # Pool adjacent months on the same reach for the rise threshold only.
        positive = rises & nearby_months[1:]
    wet_reference = earlier > 0
    assert positive.sum() >= 50 and wet_reference.sum() >= 50
    row = [
        *np.quantile(current, [0.25, 0.75]),
        np.quantile(delta, 0.75),
        np.quantile(100 * delta[wet_reference] / earlier[wet_reference], 0.75),
        np.quantile(gains[positive], 0.90),
        np.quantile(100 * gains[positive] / push_earlier[positive], 0.90),
    ]
    # Keep sub-CFS detail in the math. Public CFS is rounded separately.
    return [round(float(value), 2) for value in row]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--reach", type=int, action="append", help="Generate the expansion table for these reach IDs")
    args = parser.parse_args()
    reach_ids = tuple(sorted(set(args.reach))) if args.reach else REACH_IDS
    output_path = OUTPUT.with_name("ungaugedNoaaBaseline.generated.ts") if args.reach else OUTPUT
    export_name = "UNGAUGED_NOAA_BASELINE" if args.reach else "BETSIE_NOAA_BASELINE"
    flow = load_flow(reach_ids)
    utc_hours = np.datetime64("2018-01-01T00") + np.arange(flow.shape[0] - 26).astype("timedelta64[h]")
    # Hourly NOAA archives use UTC. The app uses the modeled timestamp's month in UTC.
    months = utc_hours.astype("datetime64[M]").astype(int) % 12 + 1
    header = [
        "// Generated by scripts/generate-betsie-noaa-baseline.py.",
        "// NOAA NWM v3 CONUS retrospective hourly streamflow, 2018–2022 (UTC).",
        "// January through December. Flow p25/p75, trend CFS/%, push CFS/%.",
        f"export const {export_name} = {{",
    ]
    output = emit_baselines(flow, months, reach_ids, header)
    if args.write:
        output_path.write_text(output, encoding="utf-8")
    else:
        sys.stdout.write(output)


def emit_baselines(flow, months, reach_ids, header):
    rows = list(header)
    for index, reach_id in enumerate(reach_ids):
        rows.append(f"  {reach_id}: [")
        for month in range(1, 13):
            nearby_months = ((months - month + 1) % 12) <= 2
            row = calibration(flow[:, index], months == month, nearby_months)
            rows.append(f"    {json.dumps(row)},")
        rows.extend(["  ],"])
    rows.append("} as const;")
    return "\n".join(rows) + "\n"


if __name__ == "__main__":
    main()
