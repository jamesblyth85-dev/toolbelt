"""Build Rationale's or Holdback's index.html (one self-contained page) from its src/ and the shared files here.
   python3 shared/build.py rationale <iteration>
   python3 shared/build.py holdback <iteration>
   python3 shared/build.py scrape <iteration>
   A tool's src/side.html, if it has one, replaces the shared side panel; its other src/*.js go in as __NAME__ (profile.js as __PROFILE__).
   Shared scripts go in where the page asks."""
import pathlib, sys, urllib.parse

SH = pathlib.Path(__file__).resolve().parent
TOOL = sys.argv[1]
ITER = sys.argv[2] if len(sys.argv) > 2 else '1'
GATE = 'd69e0d17'   # FNV-1a hash of the password screen's password, the same as Raindown's (the password itself is not kept in the source)
TILE = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="#a4532c"/><g fill="none" stroke="#f6ead2" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">{}</g></svg>'
MARKS = {
    # rain over a peaked hydrograph
    'rationale': '<path d="M21 11l-2.5 6M32 9l-2.5 6M43 11l-2.5 6"/><path d="M13 49h38"/><path d="M15 47c7 0 9-21 15-21s9 20 19 21"/>',
    # rain into a tank, held back, let out through an orifice
    'holdback': '<path d="M23 9l-2.5 6M33 7l-2.5 6M43 9l-2.5 6"/><path d="M14 21v27h28V21"/><path d="M14 34c4-2.5 8 2.5 14 0s10 2.5 14 0"/><path d="M42 44h9M48 40.5l3.5 3.5-3.5 3.5"/>',
    # a car's underside over a crest: the driveway's grades and the car's wheels
    'scrape': '<path d="M8 47l13-9 12 0 23 -12"/><path d="M14 33l3-8h19l7 6h5v6"/><circle cx="20" cy="37" r="3.4"/><circle cx="41" cy="31" r="3.4"/>'
}
T = SH.parent / TOOL
read = lambda p: pathlib.Path(p).read_text(encoding='utf-8')
mark = TILE.format(MARKS[TOOL])
mark_uri = urllib.parse.quote(mark.replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'), safe='')
scripts = {'__CORE__': read(SH / 'ifd-core.js'), '__HYDRO__': read(SH / 'hydro.js'), '__SITE__': read(SH / 'site.js'), '__TC__': read(SH / 'tc.js'), '__APP__': read(T / 'src' / 'app.js').replace('__ITER__', ITER)}
for f in sorted((T / 'src').glob('*.js')):   # a tool's own scripts: src/profile.js goes in as __PROFILE__, src/surface.js as __SURFACE__
    if f.name != 'app.js':
        scripts['__' + f.stem.upper() + '__'] = read(f)
scripts['__DELAUNATOR__'] = read(SH / 'vendor' / 'delaunator.min.js')   # Delaunator 5 (ISC), for pages that triangulate points
for k, v in scripts.items():
    assert '</script' not in v, k + ' holds </script'
page = read(T / 'src' / (TOOL + '.html'))
for k, v in (('__GATE_HEAD__', read(SH / 'gate_head.html')), ('__GATE_BODY__', read(SH / 'gate_body.html')), ('__BASE_CSS__', read(SH / 'base.css')), ('__SIDE__', read(T / 'src' / 'side.html') if (T / 'src' / 'side.html').exists() else read(SH / 'side.html')), ('__TC_DLG__', read(SH / 'tc.html'))):
    assert k in page or k == '__TC_DLG__', k
    page = page.replace(k, v)
for k, v in (('__KEY__', TOOL + '.open'), ('__GATE__', GATE), ('__ITER__', ITER), ('__MARK_URI__', mark_uri), ('__MARK__', mark)):
    page = page.replace(k, v)
# the scripts last, so nothing in them is taken for a placeholder
for k, v in [('__LEAFLET_CSS__', read(SH / 'vendor' / 'leaflet.css')), ('__LEAFLET_JS__', read(SH / 'vendor' / 'leaflet.js'))] + list(scripts.items()):
    assert page.count(k) <= 1 and (page.count(k) == 1 or k not in ('__CORE__', '__SITE__', '__APP__', '__LEAFLET_CSS__', '__LEAFLET_JS__')), k
    page = page.replace(k, v)
assert '__' + 'MARK' not in page
(T / 'index.html').write_text(page, encoding='utf-8')
(T / 'mark.svg').write_text(mark.replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'), encoding='utf-8')
print(TOOL, 'index.html', len(page) // 1024, 'kB, iteration', ITER)
