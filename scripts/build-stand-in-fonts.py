"""Cut two small stand-ins from Encode Sans: the headline style and the running text.

src/styles.css carries both inside itself, so a page has its own shapes and line breaks from the
first paint on any device. The page still loads the full variable file and changes to it. The
letters are the same, so nothing moves.

Encode Sans is under SIL OFL 1.1 and reserves its name, so the cuts carry other names. The
licence text sits beside them and must stay there.

A maintenance script, not a build step. Run it only if a weight, a width or the package changes
(fontTools and brotli needed):

    python3 scripts/build-stand-in-fonts.py
"""

import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = ROOT / "node_modules/@fontsource-variable/encode-sans"
ASSETS = ROOT / "src/assets"
# File name, font name, and the weight and width src/styles.css sets for that style.
CUTS = [
    ("stand-in-headline.woff2", "Legibility Headline", {"wght": 850, "wdth": 125}),
    ("stand-in-text.woff2", "Legibility Text", {"wght": 430, "wdth": 100}),
]
# Printable ASCII, the no-break space, the middle dot, curly quotes and the ellipsis.
LETTERS = [*range(0x20, 0x7F), 0xA0, 0xB7, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026]

for file, name, place in CUTS:
    font = TTFont(PACKAGE / "files/encode-sans-latin-standard-normal.woff2")
    font = instantiateVariableFont(font, place)
    options = subset.Options()
    options.layout_features = ["kern", "liga", "ccmp", "lnum"]
    options.hinting = False
    options.name_IDs = [0]
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=LETTERS)
    cutter.subset(font)
    for name_id, text in {1: name, 2: "Regular", 4: name, 6: name.replace(" ", "")}.items():
        font["name"].setName(text, name_id, 3, 1, 0x409)
    font["name"].setName("SIL Open Font License 1.1", 13, 3, 1, 0x409)
    font.flavor = "woff2"
    font.save(ASSETS / file)
    print(file, (ASSETS / file).stat().st_size, "bytes")

shutil.copyfile(PACKAGE / "LICENSE", ASSETS / "stand-in.LICENSE.txt")
