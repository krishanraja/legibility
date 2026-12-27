# Turns the rendered pictures into small web files. A product's shadow fades out before the edge of the picture.
import glob, os, sys
from PIL import Image
import numpy as np
src, out = sys.argv[1:3]
only = set(sys.argv[3:])
for f in sorted(glob.glob(src + "/*.png")):
    n = os.path.basename(f)[:-4]
    if only and n not in only: continue
    im = Image.open(f)
    if n == "door-front":
        im.save(f"{out}/{n}.webp", quality=84, method=4); continue
    if n.endswith(("-window", "-bench")):
        im.convert("RGB").save(f"{out}/{n}.webp", quality=78, method=6); continue
    if n.startswith("door"):
        im.convert("RGB").save(f"{out}/{n}.webp", quality=80, method=4); continue
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    edge = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y]) / (0.3 * w)
    soft = np.clip(edge, 0, 1); soft = soft * soft * (3 - 2 * soft)
    solid = np.clip((a[..., 3] / 255 - 0.8) / 0.15, 0, 1)
    a[..., 3] *= np.maximum(soft, solid)
    Image.fromarray(a.astype(np.uint8)).save(f"{out}/{n}.webp", quality=84, method=4)
