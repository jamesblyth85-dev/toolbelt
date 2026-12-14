# Scrape

Driveway and ramp long sections, checked. Scrape checks every grade and change of grade against Brisbane City Council's driveway rules or AS/NZS 2890.1, then drives the design car (the B99, or the B85) along the profile, nose into the property and nose to the road, to find where it scrapes: under the body between the wheels, or under the front or back overhang. Draw the line on the map and the ground levels along it come from the State's LiDAR model and the property boundary from the cadastre (Queensland).

Live at **https://jamesblyth85-dev.github.io/toolbelt/scrape/** and on the [PBG Civil Toolbelt](https://jamesblyth85-dev.github.io/toolbelt/). It opens on the same password screen as Raindown.

## What it does

1. **Site and line**: find the site (address, lot, lat / long), press *Draw the driveway line*, click the start (the road: the channel or kerb) and the end (the garage floor or the parking space). Drag either end to move it.
2. **Ground levels**: read along the line from the Queensland LiDAR digital elevation model (`DEM_TimeSeries_AllUsers`, the latest survey, bilinear), about 300 levels at most; the lot at the end of the line and where the line crosses into it give the property boundary chainage. Or paste a ground profile (chainage and level, a line each). LiDAR misses kerbs and edges and is good to about 0.1 to 0.3 m: survey the levels for the design.
3. **Design profile**: the rules, the car and the boundary chainage, then the points (chainage, design RL, note). Add a point, add a length at a grade, paste points, or *Start from the ground* (the ground at the road, the boundary and the end). The table shows the ground and the depth at each point, the grade to the next (% and 1 in x) and the change of grade at each point, red where it's over. *Add transitions where needed* puts in short transition grades (1 m for BCC, 2 m for AS/NZS 2890.1), centred on each change that's too sharp, as few as keep every change within the limit.
4. **Check**: a summary (grades, changes of grade, the car both ways), what fails and where, the long section with the ground and the car (drag it along the driveway, or jump to its tightest spot), and the clearance trace (under the body in mm, the overhangs in degrees to spare) as the car drives it. CSV of the points, a printed A4 report, and Save / Open (a .json project; the work is also kept in the browser).

## The rules

| | Grade inside the property | Grade outside | Change at a crest | Change at a dip | Between changes | Car |
|---|---|---|---|---|---|---|
| Brisbane City Council: residential driveway | 1 in 4 (25%) | 1 in 6 (16.7%) | 1 in 12 (8.33%) | 1 in 12 (8.33%) | at least 1 m | B99 |
| AS/NZS 2890.1: domestic driveway | 25% | not checked | 12.5% | 15% | transitions 2 m | B85 |
| AS/NZS 2890.1: car park ramp, private or residential | 25% (20% beyond 20 m) | not checked | 12.5% | 15% | transitions 2 m | B99 |
| AS/NZS 2890.1: car park ramp, public | 20% (16.7% beyond 20 m) | not checked | 12.5% | 15% | transitions 2 m | B99 |

Outside the property (the footpath and the crossover) is the council's to set, so the AS/NZS 2890.1 rules leave it unchecked: put in the council's grade if you want it checked. The car park ramps also keep the first 6 m inside the property boundary at no steeper than 1 in 20 (5%). Every limit can be changed on the page (the rules become *Custom*). These are the limits as the page sets them out: check them against your copy of the standard, BCC's driveway standard drawings (BSD-2024, BSD-2025) and the job's own requirements.

## The car

The ground clearance template of AS/NZS 2890.1 (Appendix C): knife-edge wheels on the profile one wheelbase apart, the clearance under the body measured from the chord between them, and lines rising from each wheel at the end angles under the overhangs.

| | Wheelbase | Front overhang | Rear overhang | Under the body | End angles |
|---|---|---|---|---|---|
| B99 | 3.05 m | 0.95 m | 1.20 m | 120 mm | 10° and 10° |
| B85 | 2.80 m | 0.92 m | 1.19 m | 120 mm | 10° and 10° |

Or a custom car. The car is moved along the profile in 20 mm steps, both ways; past the ends of the profile the ground carries on at the end grades. Clearances are measured vertically.

## Building and testing

Built from `src/` and the shared code in `../shared/` (`python3 shared/build.py scrape <iteration>` from the repo root) into the one-file `index.html`.

- `node scrape/tests/profile_test.js`: the sums against hand working (grades and zones, changes of grade, the car on the flat, on a crest and in a dip, transitions).
- `NODE_PATH=/opt/npm-tools/node_modules node scrape/tests/ui_test.js`: the page in headless Chrome, with canned LiDAR and cadastre answers (the line, the boundary, start from the ground, transitions, the car, paste, rules, CSV, save and open, the report, the LiDAR down, outside Queensland, drawing on the map).

Ground levels and lot boundaries © State of Queensland (CC BY 4.0). See `LICENSES.txt`.
