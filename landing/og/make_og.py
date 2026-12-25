#!/usr/bin/env python3
"""Regenerate og/ru.png and og/en.png (1200x630) with headless Chrome. Run by hand, commit the PNGs."""

import html
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from build import load  # noqa: E402

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TEMPLATE = """<!doctype html><meta charset="utf-8"><style>
@font-face {{ font-family: G; font-weight: 600; src: url({fonts}/geologica-cyrillic.woff2); unicode-range: U+0400-045F; }}
@font-face {{ font-family: G; font-weight: 600; src: url({fonts}/geologica-latin.woff2); unicode-range: U+0000-00FF, U+2000-206F; }}
body {{ margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #f5f6f8; color: #0c1018; font-family: G; }}
.rings {{ position: absolute; width: 900px; height: 900px; right: -430px; top: -135px; border-radius: 50%;
  background: radial-gradient(circle, #3a36f0 0 90px, transparent 91px 169px, #e6e6ff 170px 250px, transparent 251px 319px, #e6e6ff 320px 380px, transparent 381px 448px, #e6e6ff 449px 450px); }}
.brand {{ position: absolute; left: 80px; top: 72px; display: flex; align-items: flex-end; gap: 16px; }}
.brand svg {{ height: 52px; }}
.brand span {{ color: #3a36f0; font-size: 50px; line-height: 1; font-weight: 500; margin-bottom: -2px; }}
.lg-tile, .lg-dot {{ fill: #3a36f0; }} .lg-mark {{ stroke: #fff; }} .lg-markdot {{ fill: #fff; }} .lg-word {{ stroke: #0c1018; }}
h1 {{ position: absolute; left: 80px; bottom: 80px; width: 860px; margin: 0; font-size: 84px; line-height: 1.06; letter-spacing: -0.032em; text-wrap: balance; }}
</style><div class="rings"></div><div class="brand">{logo}<span>Social</span></div><h1>{h1}</h1>"""


def main():
    logo = (ROOT / "src" / "logo.svg").read_text(encoding="utf-8")
    for lang in ("ru", "en"):
        page = TEMPLATE.format(fonts=(ROOT / "fonts").as_uri(), logo=logo, h1=html.escape(load(lang)["h1"]).replace(" в ", " в&nbsp;"))
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "og.html"
            source.write_text(page, encoding="utf-8")
            subprocess.run(
                [CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                 "--force-device-scale-factor=1", "--window-size=1200,630", "--virtual-time-budget=2000",
                 f"--user-data-dir={tmp}/profile", f"--screenshot={ROOT / 'og' / (lang + '.png')}", source.as_uri()],
                check=True, timeout=40, capture_output=True)


if __name__ == "__main__":
    main()
