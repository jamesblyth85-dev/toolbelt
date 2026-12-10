"""Build Raindown's index.html (one self-contained page) from the files in src/.
   python3 build.py <iteration>      -> ../index.html, and build/ (core.js, summary.js with the coastline in) for the tests"""
import pathlib, sys, urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
ITER = sys.argv[1] if len(sys.argv) > 1 else '1'
GATE = 'd69e0d17'   # FNV-1a hash of the password screen's password (the password itself is not kept in the source)
MARK = ('<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="#a4532c"/>'
        '<g fill="none" stroke="#f6ead2" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M21 12l-3 7M33 10l-3 7M45 12l-3 7"/><path d="M32 24v19M24.5 35.5L32 43l7.5-7.5"/><path d="M16 44v7h32v-7"/></g></svg>')


def read(name):
    return (HERE / name).read_text(encoding='utf-8')


aus = read('aus_outline.txt').strip()
core = read('core.js')
summary = read('summary.js').replace("'__AUS__'", "'" + aus + "'")
app = read('app.js').replace('__ITER__', ITER)
page = read('raindown.html')
mark_uri = urllib.parse.quote(MARK.replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"'), safe='')
for k, v in (('__LEAFLET_CSS__', read('vendor/leaflet.css')), ('__LEAFLET_JS__', read('vendor/leaflet.js')), ('__CORE__', core), ('__SUMMARY__', summary), ('__APP__', app),
             ('__MARK_URI__', mark_uri), ('__MARK__', MARK), ('__ITER__', ITER), ('__GATE__', GATE)):
    assert k in page, k
    page = page.replace(k, v)
assert '</script' not in core + summary + app, 'a script holds </script'
(HERE.parent / 'index.html').write_text(page, encoding='utf-8')
out = HERE.parent / 'build'; out.mkdir(exist_ok=True)
(out / 'core.js').write_text(core, encoding='utf-8'); (out / 'summary.js').write_text(summary, encoding='utf-8')
print('index.html', len(page) // 1024, 'kB, iteration', ITER)
