# Raindown

ARR design rainfall for any address. Type an address, see it on the map, and download the ARR Data Hub's rainfall data for the site in one zip:

- **IFD only**: every design rainfall (IFD) table the Data Hub has for the point (the default 2030 and 1961–1990 baselines, BoM 2016 and any regional tables), as depths and as intensities.
- **All rainfall data**: the IFD tables plus the climate change adjusted IFD tables, the temporal patterns (point and areal zips), storm losses and climate change adjusted losses, the median and 10–90% pre-burst depths, ARF parameters, climate change factors and the river region.

Every download also holds the Data Hub's own answer, a README, a printable summary with the point on a map, and a **DRAINS** folder with the files DRAINS's hydrology import reads, named and laid out as it knows them:

- `Storm_Losses.txt`: storm losses and median pre-burst in the ARR Data Hub layout DRAINS reads (all rainfall data).
- `Temporal_Patterns.zip`: the point temporal patterns for the region (all rainfall data).
- `2016_depths_<lat>_<lon>_ifds.csv` and `..._ifds_all.csv`: the BoM 2016 IFD depth files, exactly as saved from the Bureau's page.
- `IFD_coefficients_fitted.csv` (every download): coefficients C0 to C6 for 63.2%, 0.5EY, 0.2EY, 10%, 5%, 2% and 1%, fitted by Raindown to the BoM 2016 depths the ARR Data Hub carries (BoM's published depths to one decimal, 5 minutes to 7 days; its 39.35% and 18.13% columns are BoM's 0.5EY and 0.2EY). Fitted as BoM's own are, depth = e^(C0 + C1 ln T + ... + C6 (ln T)^6) with T in minutes, by least squares on ln(depth) weighted by each value's rounding. In tests at Brisbane and Alice Springs the fitted curves are within 0.75% of BoM's own coefficient curves from 5 minutes to 7 days (BoM's own coefficients are within 0.5% of its published depths); below 5 minutes they can differ by a few per cent. The digits differ from BoM's even where the curves agree. Also on the page with a copy button (tab separated, for the hydrology import sheet).
- `IFD_coefficients.csv` instead, when BoM's own coefficients are pasted into Raindown (0.5EY and 0.2EY from the very frequent tables).

The Bureau does not allow its site to be read automatically, so its own CSV files and coefficients are saved from its page by hand when wanted: Raindown opens the page for the point, takes the dropped CSV files and the pasted coefficient tables, and only includes them for a point in the same BoM grid cell.

Live at **https://jamesblyth85-dev.github.io/toolbelt/raindown/** (inside the Toolbelt repo for now), and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/).

## Password screen

Raindown opens on a black screen asking for a password (ask James for it). Once given, it stays open in that browser tab until the tab is closed. This keeps casual visitors out; it is not security: the page and its code are public, so anything needing real protection belongs behind a login (for example on PBG's own server). The page holds only a hash of the password; to change it, put the FNV-1a hash of the new password in `GATE` in `src/build.py` and rebuild.

## Finding the site

- A Queensland street address (suggestions as you type, from the State's address points) or a lot on plan (`Lot 3 RP12345`).
- An address elsewhere in Australia (OpenStreetMap Nominatim, one search per press of Go).
- A latitude and longitude (`-27.4698, 153.0251`), or a click on the map. The pin can be dragged.
- A link: `?lat=-27.4698&lon=153.0251`, `?q=1 George St Brisbane`, add `&what=all` to choose all rainfall data.

## How it gets the data

The ARR Data Hub does not let web pages read its answers, so Raindown asks it through the same small relay as Groundwork, Sandpit and Griddy (a Cloudflare Worker at `arr-ifd.jamesblyth85.workers.dev`, version 3 or later for all rainfall data). Only the latitude and longitude are sent. If the relay can't be reached, Raindown links to the Data Hub's results page: save it as text and Raindown builds the zip from the saved file.

## Files

- `index.html`: the whole tool, one self-contained page (built; don't edit it by hand).
- `src/`: the source. `python3 src/build.py <iteration>` builds `index.html`.
  - `core.js`: reads the Data Hub's answer, writes the CSV files and the zip, reads addresses.
  - `summary.js`: the README.txt and Summary.html in each download.
  - `app.js`, `raindown.html`: the page.
  - `vendor/`: Leaflet 1.9.4 (BSD 2-Clause).
- `tests/`: Node and headless Chrome tests.
- `LICENSES.txt`: the third-party licences and data credits.

GitHub Pages serves this repository from branch `main`, folder `/ (root)`.

---

Raindown v1.0. Developed by James Blyth using Claude.
