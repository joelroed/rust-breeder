"""
Dev tool: renders gene letters on tile backgrounds in a few fonts and sizes,
and cuts real tiles out of a labelled in-game capture. `npm run templates`
then turns these PNGs into src/scanner/templates.json.

Requires Python 3 with Pillow. Only needed if you want to regenerate templates.
Usage: python scripts/make-glyphs.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "glyphs"
OUT.mkdir(exist_ok=True)
BG = {"G": (100, 130, 50), "Y": (100, 130, 50), "H": (100, 130, 50), "W": (160, 78, 64), "X": (160, 78, 64)}
INK = (214, 214, 200)
FONTS = [
    ("roboto-cond", "/usr/share/fonts/truetype/google-fonts/ofl/roboto/Roboto[wdth,wght].ttf", b"Condensed Bold"),
    ("roboto", "/usr/share/fonts/truetype/google-fonts/ofl/roboto/Roboto[wdth,wght].ttf", b"Bold"),
    ("liberation", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", None),
    ("dejavu", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", None),
]
SIZES = [16, 20, 26, 34, 48]


def load(path, var, px):
    f = ImageFont.truetype(path, px)
    if var:
        f.set_variation_by_name(var)
    return f


def tile(letter, font, size, scale=4):
    S = size * scale
    im = Image.new("RGB", (S, S), BG[letter])
    d = ImageDraw.Draw(im)
    f = font(int(S * 0.72))
    l, t, r, b = d.textbbox((0, 0), letter, font=f)
    d.text(((S - (r - l)) / 2 - l, (S - (b - t)) / 2 - t), letter, font=f, fill=INK)
    # Pad with a dark frame like the in-game gaps, then downscale (blur like a capture).
    pad = Image.new("RGB", (S + 2 * scale * 3, S + 2 * scale * 3), (40, 40, 38))
    pad.paste(im, (scale * 3, scale * 3))
    return pad.resize((size + 6, size + 6), Image.LANCZOS)


for name, path, var in FONTS:
    for size in SIZES:
        for letter in "GYHWX":
            tile(letter, lambda px: load(path, var, px), size).save(OUT / f"{name}_{size}_{letter}.png")

# Real tiles from a labelled capture (rustbreeder's scanner preview of X G G W Y X).
cap = Image.open(Path(__file__).parent.parent / "src/scanner/__fixtures__/rustbreeder-preview.png").convert("RGB")
for i, letter in enumerate("XGGWYX"):
    x = 313 + 36 * i
    cap.crop((x - 3, 411, x + 22 + 3, 437)).save(OUT / f"real_{i}_{letter}.png")
print("glyphs written to", OUT)
