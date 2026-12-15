# Shared code for Rationale, Holdback and Scrape

- `ifd-core.js`: Raindown's core (reading the ARR Data Hub's answer, the address search), copied from `raindown/src/core.js` so the tools run without Raindown.
- `hydro.js`: the sums. QUDM's C10 table and frequency factors, the IFD read log-log, tc (Friend's equation, Bransby-Williams, travel times, standard inlet times), the rational method, the trapezoidal storm hydrographs, the ARR 2019 ensemble (temporal pattern zip and increments, IL/CL losses with pre-burst, time-area flows, mean or median of the patterns), orifices and weirs with a tailwater, level-pool routing (modified Puls), the PSD and OSD check, and the auto-size.
- `site.js`: the site panel (search, map, the Data Hub through the relay, the IFD table choice, a saved Data Hub file). Scrape uses it without the rainfall (`window.SITE_NO_IFD`) and takes map clicks through `Site.onMapClick`.
- `tc.js`, `tc.html`: the tc dialog.
- `side.html`, `base.css`, `gate_head.html`, `gate_body.html`: the page parts the tools share (a tool's own `src/side.html` replaces `side.html`) (the password screen is Raindown's, with the same password).
- `vendor/`: Leaflet 1.9.4 (BSD 2-Clause); Delaunator 5 (ISC, inlined where a page asks for `__DELAUNATOR__`); `libredwg/`, LibreDWG for the web (GPL v3), fetched by Scrape only when a DWG is opened; `dwgkit/`, acadrust as WebAssembly with its loader (MPL 2.0), fetched by Scrape only when a DWG is opened, to read Civil 3D surfaces from it.
- `build.py`: `python3 shared/build.py rationale|holdback|scrape <iteration>` builds that tool's one-file `index.html` and its `mark.svg`.

## Tests

- `node shared/tests/hydro_test.js`: the sums against hand working (C10, Cy, intensities, tc, the rational method, routing against a fine step-by-step integration, mass balance, auto-size meets every PSD and is the least area).
- `NODE_PATH=/opt/npm-tools/node_modules node shared/tests/ui_test.js`: both pages in headless Chrome, the relay answering from `tests/brisbane_ifd.txt` (the Data Hub's default IFD, losses and pre-burst at Brisbane CBD, December 2026) and `tests/Point_ECnorth_synthetic.zip`.
- Scrape's own tests are in `scrape/tests/` (see its README); `tests/harness.js` takes a tool's own canned answers (`opt.route`) and can open the page over http (`opt.http`).
- `tests/make_patterns.js` makes that zip: a stand-in in the Data Hub's layout (the real one couldn't be fetched where these were written), so the tests check the sums, not the real ECnorth patterns.
