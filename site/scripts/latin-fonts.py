"""The kit's faces again, with only the letters of Western European text.

A page in English needs a third of what a full face carries, and the faces are
most of what a page weighs. These load first; the full face loads when a page
shows a letter that is not in them. Run it by hand when the kit's faces change:

    python3 site/scripts/latin-fonts.py      (needs fonttools and brotli)
"""

import pathlib

from fontTools import subset

SITE = pathlib.Path(__file__).resolve().parent.parent
KIT = SITE.parent / "brand" / "type" / "fonts"
OUT = SITE / "src" / "assets" / "fonts"
# The same range is written in src/styles/global.css.
RANGE = "U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212"

OUT.mkdir(parents=True, exist_ok=True)
for face in sorted(KIT.glob("*.woff2")):
    target = OUT / f"{face.stem}.latin.woff2"
    subset.main(
        [
            str(face),
            f"--unicodes={RANGE}",
            "--layout-features=*",
            "--flavor=woff2",
            f"--output-file={target}",
        ]
    )
    print(f"{target.name} {face.stat().st_size} -> {target.stat().st_size}")
