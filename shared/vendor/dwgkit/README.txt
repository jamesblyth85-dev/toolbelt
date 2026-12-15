acadrust compiled to WebAssembly, with its loader: dwgkit.js (the loader, and the list a Civil 3D surface is chosen from) and
cadwasm.wasm.gz (the WebAssembly, gzipped). Scrape fetches both the first time a DWG is opened, to read Civil 3D surfaces
straight from the drawing. The same build writes the DWG exports of Groundwork, Sandpit, Pitboss, Griddy and Crosscut.

Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/).
Source: https://github.com/hakanaktt/acadrust (commit 48df4368). The wrapper built round it is in the dwg-writer skill.
