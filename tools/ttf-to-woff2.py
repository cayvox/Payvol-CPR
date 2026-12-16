#!/usr/bin/env python3
"""Convert the brand kit's ttf fonts to woff2 for the site.

Format conversion only: glyphs, metrics, and names are untouched, so this
respects the rule that kit assets are never redrawn or restyled. The ttf files
in brand/type/fonts stay the committed source; site/public/fonts holds the
derived woff2 the browser loads.

Usage: python3 tools/ttf-to-woff2.py    (needs: pip install fonttools brotli)
"""

import glob
import os
import sys

try:
    from fontTools.ttLib import TTFont
except ImportError:
    sys.exit('fonttools missing: pip3 install --user fonttools brotli')

SRC = 'brand/type/fonts'
DST = 'site/public/fonts'


def main() -> int:
    if not os.path.isdir(SRC):
        return int(bool(sys.stderr.write(f'{SRC} not found; run from the repo root\n')))
    os.makedirs(DST, exist_ok=True)
    total_in = total_out = 0
    for path in sorted(glob.glob(f'{SRC}/*.ttf')):
        out = os.path.join(DST, os.path.basename(path).replace('.ttf', '.woff2'))
        font = TTFont(path)
        font.flavor = 'woff2'
        font.save(out)
        size_in, size_out = os.path.getsize(path), os.path.getsize(out)
        total_in += size_in
        total_out += size_out
        print(f'{os.path.basename(path):34s} {size_in // 1024:4d}K -> {size_out // 1024:4d}K')
    print(f'{"TOTAL":34s} {total_in // 1024:4d}K -> {total_out // 1024:4d}K')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
