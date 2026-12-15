# PBG Civil Toolbelt

The entry page for Pitch Black Group's civil engineering tools:

- **Groundwork**: existing site plans for any Queensland address from open data, marked up and issued on the PBG title block. https://jamesblyth85-dev.github.io/groundwork/
- **Sandpit**: concept design on a site pushed from Groundwork: earthworks, stormwater, new services and proposed lots. https://jamesblyth85-dev.github.io/sandpit/
- **Griddy**: rain on grid in 3D: storms on a DEM or TIN, flow through Sandpit pits and pipes, flood hazard and depth / velocity heat maps. https://jamesblyth85-dev.github.io/griddy/
- **Raindown**: ARR design rainfall for any address: the IFD tables, or every rainfall layer (temporal patterns, losses, pre-burst, climate change factors) from the ARR Data Hub, in one zip. https://jamesblyth85-dev.github.io/toolbelt/raindown/
- **Rationale**: rational method peak flows to QUDM for any site, catchment by catchment and AEP by AEP, with the IFD from the ARR Data Hub, and a printable calc sheet. https://jamesblyth85-dev.github.io/toolbelt/rationale/
- **Holdback**: first-pass on-site detention: the PSD from the pre-developed site, then the smallest tank and stacked orifices that keep the developed site under it, by routing the rational method's storms or the ARR 2019 ensemble (losses, pre-burst, temporal patterns), with a tailwater if there is one. https://jamesblyth85-dev.github.io/toolbelt/holdback/
- **Scrape**: driveway and ramp long sections: every grade and change of grade against Brisbane City Council's rules, AS/NZS 2890.1 or AS 2890.2, and whether the design vehicle scrapes (a car, an SRV, MRV or HRV, the Council's refuse vehicle or a 19 m semi-trailer), nose in and nose out. The ground from the LiDAR along a line on the map (Queensland), or from existing and design surfaces (LandXML, DXF, DWG or points) cut along the line. https://jamesblyth85-dev.github.io/toolbelt/scrape/
- **Pitboss** (formerly Mosh Pit): IPWEA pits and manholes, Civilmart headwalls and Humes RCP as ACIS 3D solids in DXF. https://jamesblyth85-dev.github.io/pitboss/
- **Crosscut**: sections through Navisworks models (NWD, NWC, FBX) and DWG / DXF surfaces, drawn as A1 earthworks layout and section sheets in the PBG style. https://jamesblyth85-dev.github.io/crosscut/

Live at **https://jamesblyth85-dev.github.io/toolbelt/**

## Hosting

GitHub Pages serves this repository from branch `main`, folder `/ (root)`.

Raindown, Rationale, Holdback and Scrape live in their own folders here for now; Rationale, Holdback and Scrape share the code in `shared/` (see its README).

`index.html` is self-contained (logos, icons and the example pictures are inline), so it needs no other files.
`.nojekyll` tells GitHub Pages to serve the files as they are.

To change where a tool opens, edit the `href` on its "Open" button in `index.html` (search for `data-tool`).

---

Developed by James Blyth using Claude.
