"""
Dev tool: renders what the scanner reads besides genes, in the game's UI font
(Roboto Condensed Bold): the item names it recognises (the title above the item
info panel) and the digits of stack counts ("x2" in the clicked slot).
`npm run templates` then turns these PNGs into src/scanner/titles.json and digits.json.

Also writes title masks for other plants into the test fixtures, so tests can
paint them onto the real capture in place of its own title.

Requires Python 3 with Pillow, and `npm install` (for the font).
Usage: python scripts/make-titles.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent.parent
FONT = ROOT / "node_modules/@fontsource/roboto-condensed/files/roboto-condensed-latin-700-normal.woff"
OUT = Path(__file__).parent / "titles"
FIXTURES = ROOT / "src/scanner/__fixtures__/titles"

BERRIES = ["red", "blue", "yellow", "green", "white", "black"]
NAMES = {
    "hemp": ["HEMP SEED", "HEMP CLONE"],
    "corn": ["CORN SEED", "CORN CLONE"],
    "pumpkin": ["PUMPKIN SEED", "PUMPKIN CLONE", "PUMPKIN PLANT CLONE"],
    "potato": ["POTATO SEED", "POTATO CLONE"],
    **{f"{b}-berry": [f"{b.upper()} BERRY SEED", f"{b.upper()} BERRY CLONE"] for b in BERRIES},
    # Other items with genes that we don't sort: recognising them stops them being mistaken for one we do.
    "none": ["WHEAT SEED", "WHEAT CLONE", "SUNFLOWER SEED", "SUNFLOWER CLONE", "ROSE SEED", "ROSE CLONE", "ORCHID SEED", "ORCHID CLONE"],
}


def render(text, px):
    f = ImageFont.truetype(str(FONT), px)
    l, t, r, b = f.getbbox(text)
    im = Image.new("L", (r - l + 2 * px, b - t + px), 0)
    ImageDraw.Draw(im).text((px - l, px // 2 - t), text, font=f, fill=255)
    return im.crop(im.getbbox())


def ink_on_dark(mask):
    """Light text on a dark background, like the game's title."""
    bg = Image.new("RGB", (mask.width + 16, mask.height + 16), (52, 53, 55))
    bg.paste((232, 221, 212), (8, 8), mask)
    return bg


OUT.mkdir(exist_ok=True)
for old in OUT.glob("*.png"):
    old.unlink()
for plant, names in NAMES.items():
    for name in names:
        ink_on_dark(render(name, 72)).save(OUT / f"{plant}__{name.replace(' ', '_')}.png")

# Masks sized like the 1080p capture: 26px type, drawn about 5.5% wider in game.
FIXTURES.mkdir(exist_ok=True)
for name in ["HEMP SEED", "YELLOW BERRY CLONE", "WHITE BERRY SEED", "BLACK BERRY CLONE", "PUMPKIN SEED", "WOODEN BOX"]:
    m = render(name, 26)
    m.resize((round(m.width * 1.055), m.height), Image.LANCZOS).save(FIXTURES / f"{name.replace(' ', '_').lower()}.png")
print("titles written to", OUT, "and", FIXTURES)

# Stack counts ("x2") in the corner of the selected slot: digits in the same font, light on the slot's blue.
DIGITS = Path(__file__).parent / "digits"
DIGITS.mkdir(exist_ok=True)
for old in DIGITS.glob("*.png"):
    old.unlink()
for px in [10, 12, 14, 17, 20, 26, 34]:
    for d in "0123456789":
        f = ImageFont.truetype(str(FONT), px * 4)
        l, t, r, b = f.getbbox(d)
        big = Image.new("RGB", (r - l + 16, b - t + 16), (38, 96, 142))
        ImageDraw.Draw(big).text((8 - l, 8 - t), d, font=f, fill=(160, 175, 190))
        big.resize((max(1, big.width // 4), max(1, big.height // 4)), Image.LANCZOS).save(DIGITS / f"{px}_{d}.png")
print("digits written to", DIGITS)
