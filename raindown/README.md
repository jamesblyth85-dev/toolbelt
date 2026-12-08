# Raindown

ARR design rainfall for any address. Type an address, see it on the map, and download the ARR Data Hub's rainfall data for the site in one zip:

- **IFD only**: every design rainfall (IFD) table the Data Hub has for the point (the default 2030 and 1961–1990 baselines, BoM 2016 and any regional tables), as depths and as intensities.
- **All rainfall data**: the IFD tables plus the climate change adjusted IFD tables, the temporal patterns (point and areal zips), storm losses and climate change adjusted losses, the median and 10–90% pre-burst depths, ARF parameters, climate change factors and the river region.

Every download also holds the Data Hub's own answer (the text file DRAINS imports), a README and a printable summary with the point on a map.

Live at **https://jamesblyth85-dev.github.io/toolbelt/raindown/** (inside the Toolbelt repo for now), and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/).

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
