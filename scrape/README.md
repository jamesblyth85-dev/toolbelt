# Scrape

Driveway and ramp long sections, checked. Scrape checks every grade and change of grade against Brisbane City Council's rules, AS/NZS 2890.1 or AS 2890.2. Then it drives the design vehicle along the profile, nose into the property and nose to the road, to find where it scrapes: under the body between the wheels, or under the front or back overhang. The vehicle can be a car (B99, B85), a rigid truck (SRV, MRV, HRV), the Council's refuse vehicle or a 19 m semi-trailer.

The ground comes from the State's LiDAR model along a line drawn on the map (Queensland), from an existing surface, or pasted. The design comes from a design surface, or is typed in. Surfaces are read from LandXML, DXF, DWG or a points file and cut along the line.

Live at **https://jamesblyth85-dev.github.io/toolbelt/scrape/** and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/). It opens on the same password screen as Raindown.

## What it does

1. **Site and line**: find the site (address, lot, lat / long), press *Draw the driveway line*, click the start (the road: the channel or kerb) and the end (the garage floor or the parking space). Drag either end to move it.
2. **Ground and surfaces**:
   - With no surfaces, the ground is read along the line from the Queensland LiDAR digital elevation model (`DEM_TimeSeries_AllUsers`, the latest survey, bilinear), about 300 levels at most. LiDAR misses kerbs and edges and is good to about 0.1 to 0.3 m: survey the levels for the design. Or paste a ground profile (chainage and level, a line each).
   - **Existing surface** and **design surface**: open each from
     - LandXML (`.xml`) from Civil 3D or 12d: the TIN's points and faces (a face marked as a void is left out). If the file holds several surfaces, Scrape takes the one whose name looks like existing or design ground, else the first, and names the others;
     - DXF or DWG: 3D faces, polyface meshes and polygon meshes in model space. A DWG from Civil 3D keeps its surfaces as Civil 3D objects, not 3D faces: Scrape reads them from the drawing and lists them, to choose the one to open (the one whose name looks like existing or design ground is ticked; a DXF doesn't carry them, so open the DWG or export LandXML). The Civil 3D reader (acadrust, about 1.4 MB) and LibreDWG (about 2 MB, for the 3D faces) load the first time a DWG is opened;
     - points (`.csv`, `.txt`): x, y, z with a point number first if they have one, or northing, easting, z, triangulated (the long, thin triangles round the outside left out).
   - On MGA2020 (Scrape sees it from the coordinates; the zone is the site's, else 56) the line on the map cuts the surfaces and their outlines show on the map. Otherwise, or as well, draw the line on the surfaces' plan (drag to pan, wheel to zoom) or type its ends.
   - The existing surface along the line is the ground (shown broken where the line leaves the surface). The design surface along the line becomes the design points: only the points needed to stay within 5 mm of it (or as set). They follow the surface while the line moves, until a point is changed by hand.
   - The property boundary comes from the cadastre where the line crosses into the lot at its end (Queensland, on the map's line).
   - Surfaces are read on this computer, not uploaded, and not kept in the project: open them again after opening a project.
3. **Design profile**: the rules, the vehicle and the boundary chainage, then the points (chainage, design RL, note). Add a point, add a length at a grade, paste points, *Start from the ground* (the ground at the road, the boundary and the end) or *Design from the surface*.
   - The table shows the ground and the depth at each point, the grade to the next (% and 1 in x) and the change of grade at each point, red where it's over.
   - *Add transitions where needed* puts in transition grades, centred on each change that's too sharp, as few as keep every change within the limit. Each is the rules' transition length: 1 m for BCC residential, 2 m for AS/NZS 2890.1, the length of travel for AS 2890.2 and BCC service vehicles.
   - *The vehicle's dimensions* opens every dimension. Changing one makes it a custom vehicle.
4. **Check**:
   - a summary (grades, changes of grade, the vehicle both ways) and what fails and where;
   - the long section with the ground and the vehicle (drag it along the driveway, or jump to its tightest spot);
   - the clearance trace as it drives (under the body in mm, the overhangs in degrees to spare).

   Also: CSV of the points, a printed A4 report, and Save / Open (a .json project). The work is also kept in the browser.

## The rules

| | Grade inside the property | Grade outside | First part inside | Change of grade (crest / dip) | Vehicle |
|---|---|---|---|---|---|
| Brisbane City Council: residential driveway | 1 in 4 (25%) | 1 in 6 (16.7%) | | 8.33% / 8.33% in any 1 m | B99 |
| AS/NZS 2890.1: domestic driveway | 25% | not checked | | 12.5% / 15% at a point | B85 |
| AS/NZS 2890.1: car park ramp, private or residential | 25% (20% beyond 20 m) | not checked | 5% for 6 m | 12.5% / 15% at a point | B99 |
| AS/NZS 2890.1: car park ramp, public | 20% (16.7% beyond 20 m) | not checked | 5% for 6 m | 12.5% / 15% at a point | B99 |
| Brisbane City Council: service and refuse vehicle access | 1 in 10 (10%) | not checked | 5% for 6 m | 5% in any 10.3 m | refuse vehicle |
| AS 2890.2: small rigid vehicle (up to 6.4 m) | 1 in 6.5 (15.4%) | not checked | 5% for 6.6 m | 1 in 12 in any 4 m | SRV |
| AS 2890.2: rigid vehicle up to 12.5 m | 1 in 6.5 (15.4%) | not checked | 5% for 6.6 m | 1 in 16 in any 7 m | HRV |
| AS 2890.2: articulated vehicle up to 19 m | 1 in 6.5 (15.4%) | not checked | 5% for 9.1 m | 1 in 16 in any 10 m | 19 m semi-trailer |

**Changes of grade over a length of travel**: every run of changes closer together than that length is added up (a crest falling, a dip rising) and checked against the limit. Two changes exactly that length apart are not added. So a transition of that length with a change at each end passes, and a vertical curve made of many small changes is checked as the curve it is. BCC's "rate of change at most 1:12 over at least 1 m" is read this way, over 1 m.

**Where the limits come from**:

- BCC residential: the Council's driveway technical standards.
- BCC service vehicles: the Transport, access, parking and servicing PSP as traffic reports quote it for the Council's refuse vehicle (changes of grade no more than 5% over the length of the longest vehicle, 10.3 m).
- AS 2890.2:2018: published compliance summaries (1:6.5 on ramps, 1:8 where vehicles reverse on them).
- AS/NZS 2890.1:2004.

Outside the property (the footpath and the crossover) is the council's to set, so the standards' rules leave it unchecked: put in the council's grade to check it.

Every limit can be changed on the page (the rules become *Custom*). These are the limits as the page sets them out: check them against your copy of the standards, the current planning scheme policies and standard drawings, and the job's own requirements.

## The vehicles

The ground clearance template, its wheels knife edges on the profile:

- a single axle sits on the profile, and an axle group's centre sits at the mean of its axles' levels (an equalising bogie);
- each body rests on its two supports, the front one where the chord between them is the wheelbase long;
- a semi-trailer rests on its kingpin (on the prime mover's chord) and its own axle group;
- the clearance under each body is measured vertically from that chord, between its axles. A semi-trailer's is measured from its axle group forward to the prime mover's rear;
- under the overhangs, lines rise at the end angles from the last axles' own contacts with the ground;
- for a semi-trailer, the fifth wheel's pitch (the trailer against the prime mover) is reported, and checked against a limit if you set one.

The vehicle is moved along the profile in 20 mm steps, both ways. Past the ends of the profile the ground carries on at the end grades. The ground is straight between its points, so the tightest spot is always at a point or at an end: those are the places looked at, exactly.

| | Wheelbase | Front / rear overhang | Rear axles | Under the body | End angles |
|---|---|---|---|---|---|
| B99 car | 3.05 m | 0.95 / 1.20 m | 1 | 120 mm | 10° / 10° |
| B85 car | 2.80 m | 0.92 / 1.19 m | 1 | 120 mm | 10° / 10° |
| SRV, 6.4 m | 3.8 m | 1.05 / 1.55 m | 1 | 200 mm* | 15° / 12°* |
| MRV, 8.8 m | 5.0 m | 1.5 / 2.3 m | 1 | 250 mm* | 15° / 12°* |
| HRV, 12.5 m | 6.6 m | 2.4 / 3.5 m | 2, 1.4 m apart | 250 mm* | 15° / 12°* |
| Refuse vehicle, 10.2 m (BCC rear loader) | 5.5 m | 1.513 / 3.222 m | 2, 1.37 m apart* | 250 mm* | 15.5° / 15°* |

The 19 m semi-trailer:

- prime mover: wheelbase 5.8 m to the drive tandem (1.3 m apart), front overhang 1.4 m, kingpin 0.5 m ahead of the tandem, 250 mm under it*, 15° approach*;
- semi-trailer: 9.5 m from the kingpin to its tri-axle group (1.37 m apart), rear overhang 2.8 m, 300 mm under it*, 10° departure*. That's the legal limit, kingpin to rear 12.3 m and kingpin to the axle group 9.5 m (ADR 43/04): the worst case over a crest.

Where the dimensions come from:

- the cars: AS/NZS 2890.1 Appendix C;
- SRV, MRV and HRV: AS 2890.2 Table 2.1;
- the refuse vehicle: BCC's turning template BSD-3008 (Acco 2350 rear loader).

\* Typical values, not from a standard: set them from AS 2890.2 Appendix A's ground clearance diagrams or from the vehicle itself, under *The vehicle's dimensions*.

## Building and testing

Built from `src/` and the shared code in `../shared/` into the one-file `index.html`: `python3 shared/build.py scrape <iteration>` from the repo root. The DWG reader (`../shared/vendor/libredwg/`) stays a separate file and is fetched only when a DWG is opened. Open Scrape from its web address for that: a page saved on its own reads LandXML, DXF and points, not DWG.

- `node scrape/tests/profile_test.js`: the sums against hand working. Covers grades and zones, changes of grade at a point and over a length of travel, transitions, the car on the flat, a crest and a dip, a tandem by hand, the semi-trailer's kingpin and fifth wheel by hand, and the exact search against a finely cut ground.
- `node scrape/tests/surface_test.js`: a sloping, humped surface as LandXML, DXF (3D faces, polyface and polygon meshes), points and a surface with a hole, cut along a line against the formula. Also a DWG (LibreDWG's own test drawing) read through LibreDWG.
- `NODE_PATH=/opt/npm-tools/node_modules node scrape/tests/ui_test.js`: the page in headless Chrome with canned LiDAR and cadastre answers.
- `NODE_PATH=/opt/npm-tools/node_modules node scrape/tests/ui_surface_test.js`: the page served over http with the surfaces. Covers LandXML and DXF on MGA cut along the map's line, the line moved on the plan, the design following the surface, the refuse vehicle and the semi-trailer, a DWG read in the page, and a points file on local coordinates drawn on its plan.

Ground levels and lot boundaries © State of Queensland (CC BY 4.0). See `LICENSES.txt` for Leaflet, Delaunator and LibreDWG. `tests/fixtures/libredwg-entities-3d.dwg` is from LibreDWG's test data (GPL v3).
