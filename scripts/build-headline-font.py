"""Cut the headline stand-in from Encode Sans: the one weight and width the headlines use.

src/styles.css carries the result inside itself, so a headline has its own shapes and line breaks
from the first paint, on a device with no font as wide. The page still loads the full variable
file and changes to it. The two draw the same letters, so nothing moves.

Encode Sans is under SIL OFL 1.1 and reserves its name, so the cut carries another name. The
licence text sits beside it and must stay there.

A maintenance script, not a build step. Run it only if the weight, the width or the package
changes (fontTools and brotli needed):

    python3 scripts/build-headline-font.py
"""

import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = ROOT / "node_modules/@fontsource-variable/encode-sans"
OUT = ROOT / "src/assets/headline-stand-in.woff2"
NAME = "Legibility Headline"
# Printable ASCII, the no-break space, the middle dot, curly quotes and the ellipsis.
LETTERS = [*range(0x20, 0x7F), 0xA0, 0xB7, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026]

font = TTFont(PACKAGE / "files/encode-sans-latin-standard-normal.woff2")
font = instantiateVariableFont(font, {"wght": 850, "wdth": 125})

options = subset.Options()
options.layout_features = ["kern", "liga", "ccmp", "lnum"]
options.hinting = False
options.name_IDs = [0]
cutter = subset.Subsetter(options)
cutter.populate(unicodes=LETTERS)
cutter.subset(font)
for name_id, text in {1: NAME, 2: "Regular", 4: NAME, 6: NAME.replace(" ", "")}.items():
    font["name"].setName(text, name_id, 3, 1, 0x409)
font["name"].setName("SIL Open Font License 1.1", 13, 3, 1, 0x409)

font.flavor = "woff2"
font.save(OUT)
shutil.copyfile(PACKAGE / "LICENSE", OUT.with_suffix(".LICENSE.txt"))
print(OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")
