# Holdback

First-pass on-site detention (OSD) sizing for any site in Australia. Holdback works out the permissible site discharge (PSD) from the site before development, then finds the smallest tank and the stacked orifices that keep the developed site under it in every design AEP, by routing rational method storms of 5 minutes to 24 hours through the tank. It's for sizing the tank before a DRAINS model, not instead of one. The design rainfall (IFD) comes straight from the ARR Data Hub, using Raindown's code (copied in, so Holdback doesn't need Raindown to run).

Live at **https://jamesblyth85-dev.github.io/toolbelt/holdback/** and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/). It opens on the same password screen as Raindown.

## What it does

1. **Site** and **design rainfall**: as in Rationale (an address, lot, lat / long or the map; the Data Hub's default IFD, the current (2030) baseline, unless you pick another).
2. **Site and catchments**:
   - the whole site before development, for the PSD: its area, C10 (by the fraction impervious, QUDM Table 4.5.3; the 0% impervious land table; or entered) and tc;
   - the developed part that drains to the tank: area, C10 and tc;
   - the developed part that bypasses it: the rest of the site, its C10 and tc. It goes straight out, so it counts against the PSD.

   The PSD is the pre-developed peak by the rational method (Q = Cy I A / 360, Cy = Fy × C10 at most 1.0, I at tc), unless you enter the council's (or a model's) for an AEP.
3. **Storage and outlets**: the depth from the floor to the overflow weir crest, the plan area (blank for auto), the tank length (for its dimensions), the floor RL (for the RLs), the orifice Cd, the smallest orifice allowed, the overflow weir's length and coefficient, the AEPs that set the orifices (one orifice each, lowest first) and the AEPs that must meet the PSD.

   **Auto-size**: each orifice is the largest that keeps the site's discharge (tank outflow plus bypass) within the PSD for its AEP and the checked AEPs between it and the one below; each one starts just above the level the one below reached in its AEP; the plan area is the least for which that works with the rarest storm at or below the overflow weir. Orifices are rounded down to 5 mm. Any size or level can then be changed by hand, and the check runs again.
4. **Check**: for every AEP, the PSD, the developed peak without and with the tank, the tank outflow and the bypass, the critical storm, the peak level (and RL) and the storage used, and whether the PSD is met; and the hydrograph in the critical storm (inflow, outflow, bypass, site discharge, level, PSD).

## How it routes

- Inflows: the rational method's trapezoidal hydrograph for each storm duration (5 minutes to 24 hours, plus each tc): it rises over tc to C I(td) A / 360, holds to the end of the storm and falls over tc. A storm shorter than tc gives the part of the peak it can.
- The tank: level-pool routing by the storage-indication (modified Puls) method on a fine table of levels (stable at any time step; the step is a tenth of tc, 5 to 60 seconds).
- Orifices: Q = Cd A √(2gh) to the orifice centre; part full, the wet segment with the head half its depth (the two meet when it is just full). The overflow weir: Q = Cw L h^1.5. A free outfall (no tailwater).

It has no losses, temporal patterns or tailwater, and the rational method hydrograph is a simplification, so the tank it gives is a first pass: model the final design in DRAINS.

## Out

- **Stage-storage CSV**: depth, RL, storage, each orifice's flow, the weir's and the total, every 50 mm, for DRAINS or a spreadsheet.
- **Print report**: an A4 report with the site, IFD, catchments, the tank and its outlets, the peak flows against the PSD, the critical storm's hydrograph, the method and the stage-storage-discharge table. Print it to PDF.
- **Copy** the check table; **Save** and **Open** the project (.json, with the Data Hub's answer in it). The work in progress is also kept in the browser.

## Check before you rely on it

The C10 tables and frequency factors are QUDM's; check them, the council's PSD and detention rules, and the outlet details before relying on the result. No warranty is given.

## Files

- `index.html`: the whole tool, one self-contained page (built; don't edit it by hand).
- `src/`: `holdback.html` (the page) and `app.js`. The shared code is in `../shared/` (see its README). `python3 ../shared/build.py holdback <iteration>` builds `index.html`.
- `mark.svg`: the logo.
- `LICENSES.txt`: the third-party licences and data credits.

---

Holdback v1.0. Developed by James Blyth using Claude.
