# Rationale

Rational method peak flows to the Queensland Urban Drainage Manual (QUDM) for any site in Australia. Find the site, list its catchments, and get each one's peak flow for every design AEP from 63% (1 EY) to 1%. The design rainfall (IFD) comes straight from the ARR Data Hub, using Raindown's code (copied in, so Rationale doesn't need Raindown to run).

Live at **https://jamesblyth85-dev.github.io/toolbelt/rationale/** and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/). It opens on the same password screen as Raindown.

## What it does

1. **Site**: a Queensland address or lot on plan, an address elsewhere in Australia, a latitude and longitude, or a click on the map.
2. **Design rainfall**: Rationale asks the ARR Data Hub for every IFD table at the point (through the same relay as Raindown, Groundwork and Griddy) and uses the Data Hub's default, the current (2030) baseline, unless you pick another. If the Data Hub can't be reached, open its page, save it as text and load the file.
3. **Catchments**: for each one, the area, then C10 from:
   - the fraction impervious, by QUDM Table 4.5.3 (the 1 hour 10% AEP intensity sets the row; read straight between the fi columns), or
   - the 0% impervious land table (land cover and soil permeability), or
   - a C10 you enter.

   and its tc: type it, or press ⏱ to build it up from a standard inlet time, overland sheet flow (Friend's equation with Horton's n), kerb, channel and pipe legs (length and velocity), or Bransby-Williams for a rural catchment.
4. **Peak flows**: Q = Cy I A / 360 for each AEP, with Cy = Fy × C10 (QUDM Table 4.5.2, at most 1.0) and I the intensity for a storm as long as tc (at least 5 minutes), read log-log between the IFD table's durations. With more than one catchment it also gives them all joined at one point: the sum of C × A at the longest tc (and the peaks added, for comparison).

C10 and Cy are rounded to 2 places and I to 0.1 mm/h before Q is worked out, as a calculation sheet shows them, so the sheet can be checked by hand.

## Out

- The peak flows in L/s or m³/s, the working AEP by AEP, and the intensities at the standard durations and each tc.
- **Copy** (for a spreadsheet), **CSV** (the flows and the working), **Print calc sheet** (an A4 sheet: site, IFD, method, catchments, flows and working; print it to PDF).
- **Save** writes the project (with the Data Hub's answer in it) to a .json file; **Open** brings it back, without asking the Data Hub again. The work in progress is also kept in the browser.

## Check before you rely on it

The C10 table, the 0% impervious land table and the standard inlet times are as QUDM (2017) and the TMR Road Drainage Manual (2010) give them; check them, and the council's own values (some councils set C10 or fi by zone), before relying on them. A first pass, not a substitute for engineering judgement.

## Files

- `index.html`: the whole tool, one self-contained page (built; don't edit it by hand).
- `src/`: `rationale.html` (the page) and `app.js`. The shared code is in `../shared/` (see its README). `python3 ../shared/build.py rationale <iteration>` builds `index.html`.
- `mark.svg`: the logo.
- `LICENSES.txt`: the third-party licences and data credits.

---

Rationale v1.0. Developed by James Blyth using Claude.
