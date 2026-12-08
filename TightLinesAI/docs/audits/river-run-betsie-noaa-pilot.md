# Betsie NOAA pilot review

The owner-review report shows both Betsie stretches in the existing Gauge Read card and Fresh Push Watch tab.

| Report | Push Watch window | Positive read |
| --- | --- | --- |
| Fall Chinook | Aug 10–Oct 13 | Possible push |
| Fall Coho | Aug 27–Nov 15 | Possible push |
| Fall Steelhead | Sep 15–Dec 17 | Possible push |
| Winter Steelhead | Dec 18–Feb 28 | Fresh flow rise during winter holding |

| Fishing stretch | NOAA reach | Source placement |
| --- | --- | --- |
| Betsie Lake–US-31 | `12228511` | Betsie mainstem upstream of the lake transition and downstream of the Adams Road area |
| US-31–Homestead | `12228557` | Betsie mainstem below Homestead, through US-31 and a short distance west of the bridge |

Both reach IDs, channel names, and flowline geometries were checked against NOAA. Use Spot Finder and local signage for legal fishing boundaries. [NOAA flowline service](https://maps.water.noaa.gov/server/rest/services/reference/static_nwm_flowlines/FeatureServer)

## What to look for

- **Gauge Read** uses the standard flow tiles and source details. Flow is compared with the middle 50% for that stretch and month in NOAA’s 2018–2022 archive. A meaningful swing that returns near its starting level reads **Variable**. [NOAA retrospective archive](https://registry.opendata.aws/nwm-archive/)
- **Push Watch** uses the same four-hour medians, 12- and 24-hour comparisons, event retention, and 48-hour age limit as gauged reports. Each reach has its own paired CFS and percentage thresholds based on the 90th percentiles of its positive 24-hour model changes. A fall event can reach **Possible**. Winter reports **Fresh flow rise** during holding.
- **History** uses the standard four-day strip, with each checkpoint reconstructed from available NOAA analysis cycles. Missing evidence displays **No Read**. Gauge trend uses a continuous 27-hour window. Push requires complete four-hour samples through an eligible lookback. At refresh, the flow card suppresses estimates older than six hours. [NOAA analysis API](https://api.water.noaa.gov/nwm/v1/docs/)
- **Refresh** checks NOAA every 15 minutes while the owner’s Betsie report is open in the foreground. Gauge Read chooses the newest usable analysis across the two NOAA feeds and labels estimates delayed after three hours. NOAA publication time determines when a new four-hour checkpoint can be calculated.

## What was verified

- The Dec 8, 2026 NOAA sample showed about 94 CFS at Betsie Lake–US-31 and 53 CFS at US-31–Homestead. Both were steady and below typical against modeled history. The fall Steelhead timeline filled all 24 four-hour periods and showed no qualifying rise. [NOAA water data services](https://api.water.noaa.gov/about/api)
- US-31 field checks found the historical estimate lower in 19 of 19 timestamped comparisons. Three recent operational estimates differed from field readings by −59%, +9%, and +58%. The sample supports treating the CFS and seasonal classifications as provisional. [USGS US-31 station](https://waterdata.usgs.gov/monitoring-location/USGS-04126600/)
- With 2022 held out of calibration, replay of Aug–Nov and Dec–Feb modeled flow identified one fall and one winter interval at Betsie Lake–US-31, and three fall and two winter intervals at US-31–Homestead. Betsie lacks continuous gauge measurements to establish local model accuracy or a fish-movement response.
- Route tests cover both reaches for all four reports, the Dec 18 Steelhead handoff, and access restrictions. Engine tests cover stale data, gaps, mismatched reaches and units, forecast-only payloads, spikes, and steady high water.

The production River Run Edge Function was updated to v100 on Dec 8, 2026. The public catalog and owner authentication checks passed. Review in a client that includes the latest Betsie UI while signed in as the owner. Select **River Migration → Michigan → Fall → Steelhead → Betsie River** to see the active watch in early December. Winter Steelhead appears in the picker beginning Dec 18.
