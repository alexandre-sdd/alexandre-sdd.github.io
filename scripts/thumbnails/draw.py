"""Draw the CHANEL, Tomorrow You, Zeit and Career CRM previews on the interview's own pixel grid.

Run from the repository root: python3 scripts/thumbnails/draw.py
Needs Pillow and rsvg-convert. Canvas is 360 x 225, enlarged four times.
"""
import io, subprocess
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
W, H, GROUND = 360, 225, 209
INK, DEEP, TEAL, MID, SEA, PALE, MINT = '#16323c', '#2d636e', '#427a85', '#6698a0', '#91bebd', '#aacfc6', '#c2dfd2'
STONE, SAND, CREAM, LAMP, SUN, WHITE = '#f4ddaf', '#dec9a7', '#fff3d4', '#ffe9a4', '#ffb355', '#fbfffa'
FONT = {  # 5 x 7
    'C': '01110 10001 10000 10000 10000 10001 01110', 'H': '10001 10001 10001 11111 10001 10001 10001',
    'A': '01110 10001 10001 11111 10001 10001 10001', 'N': '10001 11001 11001 10101 10011 10011 10001',
    'E': '11111 10000 10000 11110 10000 10000 11111', 'L': '10000 10000 10000 10000 10000 10000 11111',
    'M': '10001 11011 10101 10101 10001 10001 10001', 'T': '11111 00100 00100 00100 00100 00100 00100',
    'W': '10001 10001 10001 10101 10101 11011 10001', 'F': '11111 10000 10000 11110 10000 10000 10000'}


def svg(name, width):
    data = subprocess.run(['rsvg-convert', '-w', str(width), ROOT / 'assets/skyline' / name],
                          check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(data)).convert('RGBA')


def scene(shift):
    im = Image.new('RGBA', (W, H))
    stops = [(0, (0xca, 0xe9, 0xf2)), (.51, (0xe8, 0xf7, 0xf6)), (.87, (0xff, 0xf3, 0xd4)), (1, (0xff, 0xe1, 0xaf))]
    for y in range(H):
        t = y / H
        (a, p), (b, q) = next((s, e) for s, e in zip(stops, stops[1:]) if t <= e[0])
        im.paste(tuple(round(i + (j - i) * (t - a) / (b - a)) for i, j in zip(p, q)), (0, y, W, y + 1))
    clouds = svg('clouds-desktop.svg', 480)
    im.alpha_composite(clouds.crop((shift, 0, shift + W, 96)), (0, 0))
    im.alpha_composite(svg('desktop.svg', 480).crop((shift, 0, shift + W, 112)), (0, H - 112))
    return im


class Pen:
    def __init__(self, im): self.im, self.d = im, ImageDraw.Draw(im)
    def box(self, x, y, w, h, c): self.d.rectangle((x, y, x + w - 1, y + h - 1), fill=c)
    def frame(self, x, y, w, h, c, edge=INK):
        self.box(x, y, w, h, edge); self.box(x + 1, y + 1, w - 2, h - 2, c)
    def text(self, x, y, s, c, gap=1, k=1):
        for ch in s:
            for j, row in enumerate(FONT[ch].split()):
                for i, on in enumerate(row):
                    if on == '1': self.box(x + i * k, y + j * k, k, k, c)
            x += (5 + gap) * k
    def disc(self, cx, cy, r, c):
        for y in range(-r, r + 1):
            x = int((r * r + r * .8 - y * y) ** .5) if r * r + r * .8 > y * y else 0
            self.box(cx - x, cy + y, 2 * x + 1, 1, c)
    def art(self, x, y, rows, colors, k=1):
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch in colors: self.box(x + i * k, y + j * k, k, k, colors[ch])


BAG = ['...####...', '..#....#..', '..#....#..', '.########.', '##########', '####oo####', '##########', '##########', '.########.']
BOTTLE = ['...####...', '...####...', '....##....', '.########.', '.#oooooo#.', '.#oooooo#.', '.########.', '.########.', '.########.']
JACKET = ['..##..##..', '.###oo###.', '####oo####', '####oo####', '##.#oo#.##', '##.#oo#.##', '##.#oo#.##', '...#oo#...', '...####...']


def quay(p):
    p.box(0, 208, W, 2, CREAM); p.box(0, 210, W, 4, SAND); p.box(0, 214, W, 2, DEEP)
    for x in range(10, W, 24): p.box(x, 210, 1, 4, '#acb4a1')


def chanel():
    im = scene(67); p = Pen(im)
    # Paris boutique: slate roof, cream stone, black shopfront.
    for i in range(20): p.box(6 + i // 3, 46 - i, 122 - 2 * (i // 3), 1, DEEP if i % 5 else TEAL)
    p.box(10, 26, 114, 2, INK)
    for x in (22, 59, 96):
        p.frame(x - 2, 30, 18, 16, STONE, INK); p.box(x + 2, 34, 10, 12, TEAL); p.box(x + 6, 34, 1, 12, CREAM)
    p.box(4, 46, 126, 4, INK); p.box(6, 50, 122, 72, STONE); p.box(6, 50, 4, 72, CREAM); p.box(122, 50, 6, 72, SAND)
    p.box(6, 84, 122, 2, SAND)
    for y in (55, 90):
        for x in (20, 57, 94):
            p.box(x - 1, y - 1, 22, 26, SAND); p.box(x + 2, y, 16, 24, DEEP)
            p.box(x + 3, y + 1, 6, 10, MID); p.box(x + 11, y + 1, 6, 10, MID)
            p.box(x - 2, y + 18, 24, 1, INK)
            for i in range(-2, 22, 3): p.box(x + i, y + 18, 1, 7, INK)
            p.box(x - 2, y + 25, 24, 1, INK)
    # House emblem on a plaque: two back-to-back Cs, crossing in the middle.
    p.box(44, 84, 46, 34, WHITE); p.box(45, 85, 44, 32, INK)
    for cx, side in ((61, -1), (72, 1)):
        for dy in range(-12, 13):
            for dx in range(-12, 13):
                r2 = dx * dx + dy * dy
                if 64 <= r2 <= 125 and not (dx * side > 0 and abs(dy) < abs(dx) * .85): p.box(cx + dx, 101 + dy, 1, 1, WHITE)
    p.box(2, 120, 130, 90, INK); p.box(2, 120, 130, 2, CREAM)
    p.text(18, 126, 'CHANEL', WHITE, 4, 2)
    for x in (10, 90):  # display windows
        p.box(x, 158, 34, 44, CREAM); p.box(x, 196, 34, 6, WHITE)
        p.box(x + 13, 166, 8, 4, SAND); p.box(x + 15, 162, 4, 4, SAND)
        p.box(x + 10, 170, 14, 17, INK); p.box(x + 8, 172, 2, 12, INK); p.box(x + 24, 172, 2, 12, INK)
        p.box(x + 16, 187, 2, 9, SAND)
        for dx, dy in ((12, 170), (13, 172), (15, 174), (17, 175), (19, 174), (21, 172), (22, 170)): p.box(x + dx - 1, dy, 1, 1, WHITE)
        p.box(x + 16, 176, 1, 11, WHITE)
        p.box(x - 3, 146, 40, 9, WHITE); p.box(x - 3, 153, 40, 2, MINT); p.box(x - 3, 155, 40, 1, WHITE)
    p.box(51, 152, 32, 58, WHITE); p.box(53, 154, 28, 56, INK); p.box(56, 158, 10, 50, SEA); p.box(68, 158, 10, 50, SEA)
    p.box(66, 180, 1, 8, WHITE); p.box(68, 180, 1, 8, WHITE); quay(p)
    # A register of transactions. In every ordinary row both categories match.
    x, y, w = 146, 12, 148
    p.box(x + 4, y + 4, w, 196, SEA); p.frame(x, y, w, 196, WHITE)
    p.box(x + 1, y + 1, w - 2, 15, DEEP); p.box(x + 10, y + 7, 42, 3, WHITE); p.box(x + w - 34, y + 7, 24, 3, SEA)
    kinds = [(BAG, INK), (BOTTLE, TEAL), (JACKET, SEA)]
    rows = [(0, 34), (1, 30), (2, 38), (0, 42), None, (2, 34), (1, 40), (0, 36), (1, 32)]
    def pair(px, py, art, ca, cb, k=1, lit=WHITE):
        p.art(px, py, art, {'#': ca, 'o': lit}, k); p.box(px + 16 * k, py, 9 * k, 9 * k, cb)
    for i, r in enumerate(rows):
        ry = y + 18 + i * 20
        if r is None: oy = ry; continue
        art, c = kinds[r[0]]; pair(x + 12, ry + 5, art, c, c)
        p.box(x + 54, ry + 8, 30, 3, MINT); p.box(x + w - 12 - r[1], ry + 7, r[1], 5, PALE)
        if i < len(rows) - 1: p.box(x + 8, ry + 19, w - 16, 1, MINT)
    p.box(x - 5, oy - 1, w + 10, 22, INK); p.box(x - 4, oy, w + 8, 20, SUN)
    p.box(x + w - 50, oy + 7, 38, 6, INK)
    # The lens shows the pair that does not match.
    cx, cy = x + 44, oy + 10
    for i in range(30): p.box(cx + 21 + i, cy + 21 + i, 8, 8, INK)
    for i in range(6, 28): p.box(cx + 23 + i, cy + 22 + i, 3, 3, TEAL)
    p.disc(cx, cy, 33, INK); p.disc(cx, cy, 30, TEAL); p.disc(cx, cy, 28, WHITE)
    p.art(cx - 23, cy - 9, BOTTLE, {'#': TEAL, 'o': WHITE}, 2); p.box(cx + 3, cy - 9, 18, 18, INK)
    return im


def zeit():
    im = scene(0); p = Pen(im)
    # Clock tower, nine o'clock: the start of the working day.
    for i in range(14): p.box(48 - i * 2, 12 + i, 5 + i * 4, 1, DEEP if i % 5 else MID)
    p.box(50, 5, 1, 8, INK); p.box(8, 26, 84, 4, INK); p.box(12, 30, 76, 180, TEAL); p.box(12, 30, 8, 180, MID); p.box(80, 30, 8, 180, DEEP)
    p.disc(50, 66, 34, INK); p.disc(50, 66, 31, SEA); p.disc(50, 66, 29, WHITE)
    for a, b in ((0, -25), (25, 0), (0, 25), (-25, 0)): p.box(50 + a - 1, 66 + b - 1, 3, 3, INK)
    for a, b in ((12, -21), (21, -12), (21, 12), (12, 21), (-12, 21), (-21, 12), (-21, -12), (-12, -21)): p.box(50 + a, 66 + b, 1, 1, TEAL)
    p.box(49, 46, 3, 21, INK); p.box(35, 65, 16, 3, INK); p.box(48, 64, 5, 5, SUN)
    p.box(8, 104, 84, 4, INK)
    for yy in range(114, 200, 16):
        for xx in (26, 38, 50, 62, 73): p.box(xx - 2, yy, 5, 9, LAMP if (xx * 7 + yy) % 5 == 0 else DEEP)
    p.box(4, 206, 92, 4, INK); quay(p)
    # Crane.
    for yy in range(18, 209, 8):
        p.d.line((106, yy, 113, yy + 7), fill=DEEP); p.d.line((113, yy, 106, yy + 7), fill=DEEP)
    p.box(105, 10, 2, 200, INK); p.box(113, 10, 2, 200, INK)
    p.box(96, 14, 250, 2, INK); p.box(112, 7, 229, 1, DEEP)
    for xx in range(112, 340, 8): p.d.line((xx, 14, xx + 4, 7), fill=DEEP); p.d.line((xx + 4, 7, xx + 8, 14), fill=DEEP)
    p.box(94, 12, 10, 12, INK)
    # The week: five towers, one per weekday, built from fixed events and tasks.
    x0, top, cw, hh = 128, 70, 43, 15
    p.box(x0 - 2, top + 2, 5 * cw + 7, 138, SEA)
    p.frame(x0 - 4, top - 2, 5 * cw + 7, 141, WHITE)
    for c in range(1, 5): p.box(x0 + c * cw - 1, top - 1, 1, 139, MINT)
    for h in range(1, 9): p.box(x0 - 3, top + h * hh, 5 * cw + 5, 1, MINT)
    def block(c, h, n, color, edge, fixed=False):
        x, y, w, t = x0 + c * cw + 1, top + h * hh + 1, cw - 4, n * hh - 1
        p.box(x, y, w, t, edge); p.box(x, y, w - 1, t - 2, color)
        if fixed:
            for j in range(t - 2):
                for i in range(w - 1):
                    if (i + j) % 7 < 2: p.box(x + i, y + j, 1, 1, TEAL)
            p.box(x + 15, y + t // 2 - 2, 9, 7, WHITE); p.box(x + 17, y + t // 2 - 5, 5, 1, WHITE)
            p.box(x + 16, y + t // 2 - 4, 1, 2, WHITE); p.box(x + 22, y + t // 2 - 4, 1, 2, WHITE); p.box(x + 19, y + t // 2, 1, 3, INK)
        else:
            p.box(x + 5, y + 4, 22, 2, WHITE)
            if n > 1: p.box(x + 5, y + 9, 14, 2, WHITE)
    for c, h, n, kind in [(0, 0, 1, 1), (0, 1, 3, 0), (0, 4, 2, 2), (0, 6, 2, 0), (1, 0, 2, 2), (1, 2, 2, 1), (1, 4, 4, 0),
                          (2, 2, 3, 0), (2, 5, 1, 2), (2, 6, 2, 1), (3, 0, 3, 0), (3, 3, 2, 2), (3, 5, 3, 0),
                          (4, 0, 2, 2), (4, 2, 3, 0), (4, 5, 2, 1), (4, 7, 1, 2)]:
        block(c, h, n, *((TEAL, DEEP), (INK, INK, True), (MID, TEAL))[kind])
    sx, sw = x0 + 2 * cw + 1, cw - 4
    for i in range(0, sw, 4): p.box(sx + i, top + 1, 2, 1, INK); p.box(sx + i, top + 28, 2, 1, INK)
    for i in range(1, 28, 4): p.box(sx, top + i, 1, 2, INK); p.box(sx + sw - 1, top + i, 1, 2, INK)
    for c, s in enumerate('MTWTF'): p.text(x0 + c * cw + 18, top + 8 * hh + 6, s, INK)
    # One task on its way to the free slot.
    mid = sx + sw // 2
    p.box(mid - 7, 14, 15, 4, INK); p.box(mid, 18, 1, 11, INK)
    p.d.line((mid, 28, sx + 4, 36), fill=INK); p.d.line((mid, 28, sx + sw - 5, 36), fill=INK)
    p.frame(sx - 1, 36, sw + 2, 29, SUN); p.box(sx, 62, sw, 2, '#e08f35')
    p.box(sx + 5, 42, 22, 3, INK); p.box(sx + 5, 49, 14, 3, INK)
    return im


def person(p, cx, cy, s, hair, light, coat, shirt, style='now', skin='#f0bd94', shade='#d99a73', specs=True):
    """One face at every age: same glasses, same smile. s is the head half-width."""
    e = lambda x0, y0, x1, y1, c: p.d.ellipse(
        [round(v) for v in (cx + x0 * s, cy + y0 * s, cx + x1 * s, cy + y1 * s)], fill=c)
    b = lambda x, y, w, h, c: p.box(round(cx + x * s), round(cy + y * s), max(1, round(w * s)), max(1, round(h * s)), c)
    for o, c in ((1, INK), (0, coat)):
        p.d.polygon([(round(cx + x * s) + (o if x > 0 else -o), round(cy + y * s) - o) for x, y in
                     ((-.5, 1.3), (.5, 1.3), (1.3, 1.62), (1.62, 1.95), (1.78, 2.6), (1.8, 5), (-1.8, 5), (-1.78, 2.6), (-1.62, 1.95), (-1.3, 1.62))], fill=c)
    if style == 'long': e(-1.3, -1.3, 1.3, 1.75, hair)
    b(-.38, .9, .76, .55, shade)
    p.d.polygon([(round(cx + x * s), round(cy + y * s)) for x, y in ((-.5, 1.36), (-.3, 1.3), (0, 1.55), (.3, 1.3), (.5, 1.36), (0, 2.5))], fill=shirt)
    b(-.02, 2.5, .06, 2.4, INK)
    e(-1.1, -.25, -.75, .35, shade); e(.75, -.25, 1.1, .35, shade)
    e(-1.2, -1.45, 1.2, .5, hair)
    e(-.9, -1.05, .9, 1.25, skin)
    for x, y, r in ((-.7, -1.0, .5), (-.15, -1.18, .52), (.45, -1.05, .5), (-.95, -.6, .3), (.95, -.6, .3)): e(x - r, y - r, x + r, y + r, hair)
    for x, y, w in ((-.85, -1.2, .4), (-.2, -1.45, .45), (.45, -1.3, .35), (-.5, -.9, .3), (.25, -.98, .35)): b(x, y, w, .09, light)
    if style == 'beard':
        e(-.86, .3, .86, 1.35, hair); e(-.6, .05, .6, .8, skin)
    if style == 'beret':
        e(-1.45, -1.82, 1.1, -.72, INK); e(-1.15, -1.62, .1, -1.2, DEEP)
    for x in (-.45, .45):
        r = .36
        if specs: p.d.ellipse([round(cx + (x - r) * s), round(cy + (-.18 - r + .1) * s), round(cx + (x + r) * s), round(cy + (-.18 + r + .1) * s)], outline=INK, width=1 if s < 20 else 2)
        b(x - .07, -.12, .16, .2, INK)
    if specs: b(-.1, -.1, .2, .08, INK)
    b(-.06, .2, .16, .2, shade)
    b(-.26, .66, .52, .09, INK); b(-.36, .58, .12, .09, INK); b(.26, .58, .12, .09, INK); b(-.43, .5, .08, .09, INK); b(.37, .5, .08, .09, INK)


def tomorrow():
    im = scene(60); p = Pen(im)
    quay(p)
    wy, wh, ww = 62, 146, 58
    xs = (144, 216, 288)
    # The spoken answer branches into three futures. Amber marks the one being talked to.
    p.box(100, 27, xs[2] + ww // 2 - 100, 3, INK)
    for i, x in enumerate(xs): p.box(x + ww // 2 - 1, 27, 3, wy - 27, INK)
    p.box(100, 27, xs[1] + ww // 2 - 100 + 2, 3, SUN); p.box(xs[1] + ww // 2 - 1, 27, 3, wy - 27, SUN)
    for i, x in enumerate(xs): p.disc(x + ww // 2, 28, 5, INK); p.disc(x + ww // 2, 28, 3, SUN if i == 1 else WHITE)
    def window(x, sky, edge):
        t = 5 if edge == SUN else 3
        p.box(x - t - 1, wy - t - 1, ww + 2 * t + 2, wh + t + 1, INK); p.box(x - t, wy - t, ww + 2 * t, wh + t, edge)
        for j in range(wh): p.box(x, wy + j, ww, 1, sky[min(len(sky) - 1, j * len(sky) // wh)])
        return Image.new('RGBA', (ww, wh))
    def put(x, draw):
        layer = im.crop((x, wy, x + ww, wy + wh)); draw(Pen(layer)); im.paste(layer, (x, wy))
    window(xs[0], ['#1f4654', '#265463', '#326573', '#427a85'], WHITE)
    def city(q):
        for bx, by, bw in ((0, 40, 14), (16, 22, 13), (31, 48, 12), (45, 30, 14), (60, 52, 6)):
            q.box(bx, by, bw, 110, DEEP); q.box(bx, by, 2, 110, MID)
            for yy in range(by + 5, 120, 8):
                for xx in range(bx + 4, bx + bw - 2, 4):
                    if (xx * 3 + yy) % 5 < 2: q.box(xx, yy, 2, 3, LAMP)
        q.box(22, 12, 1, 10, MID)
        person(q, 29, 84, 16, '#7c3f2a', '#a14f2c', INK, WHITE, 'beard')
    put(xs[0], city)
    window(xs[1], ['#ffe1af', '#ffe9c2', '#fff3d4', '#fff3d4'], SUN)
    def paris(q):
        q.im.alpha_composite(svg('desktop.svg', 480).crop((374, 0, 374 + ww, 112)), (0, 24)); q.box(0, 130, ww, 20, SEA)
        person(q, 29, 84, 16, '#a14f2c', '#c9703f', TEAL, STONE, 'beret')
    put(xs[1], paris)
    bx = xs[1] + 24
    p.box(bx, wy + 5, 31, 16, INK); p.box(bx + 1, wy + 6, 29, 14, WHITE); p.box(bx + 9, wy + 20, 5, 4, INK); p.box(bx + 10, wy + 19, 3, 4, WHITE)
    for i, h in enumerate((4, 8, 5, 10, 7, 3)): p.box(bx + 5 + i * 4, wy + 13 - h // 2, 2, h, INK)
    window(xs[2], ['#cae9f2', '#d8f0f3', '#e8f7f6', '#e8f7f6'], WHITE)
    def coast(q):
        q.disc(44, 20, 7, LAMP); q.d.polygon([(0, 70), (18, 38), (40, 72), (54, 54), (66, 70), (66, 92), (0, 92)], fill=PALE)
        q.box(0, 86, ww, 60, SEA)
        for a, b2 in ((6, 92), (48, 98), (2, 108), (56, 112)): q.box(a, b2, 8, 1, MINT)
        person(q, 29, 84, 16, '#dfe7e4', WHITE, '#64958b', CREAM)
    put(xs[2], coast)
    # Today, at the microphone.
    layer = im.crop((0, 0, W, 208)); person(Pen(layer), 58, 118, 27, '#a14f2c', '#c9703f', DEEP, WHITE); im.paste(layer, (0, 0))
    p.box(99, 166, 3, 42, INK); p.box(90, 205, 21, 3, INK); p.box(93, 138, 15, 27, INK); p.box(95, 136, 11, 31, INK)
    p.box(95, 138, 11, 16, SEA); p.box(97, 137, 7, 1, SEA)
    for y in (141, 145, 149): p.box(95, y, 11, 1, INK)
    p.box(95, 157, 11, 4, SUN)
    # Speech bubble with a voice waveform.
    p.box(10, 12, 92, 36, INK); p.box(8, 14, 96, 32, INK); p.box(11, 14, 90, 32, SUN); p.box(10, 16, 92, 28, SUN)
    for i in range(8): p.box(66 + i // 2, 46 + i, 12 - i - i // 3, 1, INK)
    for i in range(6): p.box(68 + i // 2, 45 + i, 8 - i, 1, SUN)
    for i, h in enumerate((6, 12, 20, 10, 16, 24, 14, 8, 18, 22, 12, 16, 8, 4)): p.box(17 + i * 6, 30 - h // 2, 3, h, INK)
    return im


CASE = ['.....######.....', '.....#....#.....', '################', '################', '################', '#######oo#######',
        'oooooooooooooooo', '#######oo#######', '################', '################', '################']
MAIL = ['################', '##oooooooooooo##', '#o##oooooooo##o#', '#ooo##oooo##ooo#', '#ooooo####ooooo#', '#oooooooooooooo#',
        '#oooooooooooooo#', '#oooooooooooooo#', '################']


def crm():
    im = scene(60); p = Pen(im)
    quay(p)
    rows = (58, 114, 170)
    # Contacts live in the brick building, open roles in the office tower.
    p.box(20, 4, 24, 15, SAND); p.box(20, 8, 24, 1, '#acb4a1'); p.box(20, 14, 24, 1, '#acb4a1'); p.box(23, 1, 18, 3, INK); p.box(29, 0, 6, 1, INK)
    for x in (22, 31, 40): p.box(x, 19, 2, 8, INK)
    p.box(3, 26, 94, 5, INK); p.box(6, 31, 88, 177, SAND); p.box(6, 31, 5, 177, STONE); p.box(89, 31, 5, 177, '#acb4a1')
    for j in range(36, 206, 6):
        for i in range(14, 78, 12): p.box(i + (j // 6 % 2) * 5, j, 5, 1, STONE)
    p.box(266, 10, 88, 198, TEAL); p.box(266, 10, 5, 198, MID); p.box(349, 10, 5, 198, DEEP); p.box(263, 8, 94, 4, INK); p.box(330, 0, 1, 8, INK); p.box(300, 3, 20, 5, DEEP)
    for j in range(18, 206, 8): p.box(274, j, 72, 1, MID)
    people = [lambda q: person(q, 27, 21, 13, '#3a2a2a', '#5d4240', TEAL, STONE, 'long', '#c98d63', '#ad7049', False),
              lambda q: person(q, 27, 21, 13, '#dfe7e4', WHITE, INK, WHITE),
              lambda q: person(q, 27, 21, 13, INK, DEEP, '#64958b', CREAM, 'beard', '#9a6444', '#7d4e35', False)]
    for i, y in enumerate(rows):
        edge = SUN if i == 0 else WHITE
        for x, sky in ((23, CREAM), (283, PALE)):
            p.box(x - 4, y - 25, 62, 50, INK); p.box(x - 3, y - 24, 60, 48, edge); p.box(x, y - 21, 54, 42, sky)
        layer = im.crop((23, y - 21, 77, y + 21)); people[i](Pen(layer)); im.paste(layer, (23, y - 21))
        p.art(294, y - 11, CASE, {'#': (INK, DEEP, '#64958b')[i], 'o': LAMP}, 2)
    # Lines: one person can lead to several roles.
    x, w = 114, 132
    def wire(c, *pts):
        for (a, b), (d, e) in zip(pts, pts[1:]): p.box(min(a, d), min(b, e), abs(d - a) + 3, abs(e - b) + 3, c)
    for y, t in ((113, 92), (113, 122), (169, 152), (169, 182)):
        wire(INK, (81, y), (100, y), (100, t), (112, t)); wire(INK, (244, t), (258, t), (258, y), (276, y))
    wire(SUN, (81, 57), (112, 57)); wire(SUN, (246, 57), (276, 57))
    # Today's queue, each line with its reason.
    p.box(x + 4, 16, w, 192, SEA); p.frame(x, 12, w, 196, WHITE); p.box(x + 1, 13, w - 2, 20, DEEP)
    p.box(x + 9, 17, 13, 12, WHITE); p.box(x + 9, 17, 13, 4, SUN); p.box(x + 11, 15, 2, 4, INK); p.box(x + 18, 15, 2, 4, INK)
    p.box(x + 11, 23, 3, 2, TEAL); p.box(x + 16, 23, 3, 2, TEAL); p.box(x + 11, 26, 3, 2, TEAL)
    p.box(x + 29, 21, 48, 4, WHITE)
    for i, (y, n) in enumerate(((93, 46), (123, 36), (153, 50), (183, 40))):
        hair, skin = (('#dfe7e4', '#f0bd94'), (INK, '#9a6444'))[i // 2]
        p.disc(x + 17, y, 8, MINT); p.disc(x + 17, y - 1, 5, hair); p.disc(x + 17, y + 1, 4, skin); p.box(x + 13, y + 6, 9, 3, TEAL)
        p.box(x + 33, y - 5, n, 4, MID); p.box(x + 33, y + 2, n - 14, 3, PALE)
        p.frame(x + w - 20, y - 5, 11, 11, WHITE, MID)
        if i < 3: p.box(x + 8, y + 15, w - 16, 1, MINT)
    p.box(x - 7, 38, w + 14, 41, INK); p.box(x - 6, 39, w + 12, 39, SUN)
    p.art(x + 6, 50, MAIL, {'#': INK, 'o': WHITE}, 2)
    p.box(x + 48, 51, 52, 5, INK); p.box(x + 48, 61, 36, 4, '#b5691f')
    p.frame(x + w - 21, 50, 16, 16, WHITE)
    return im


for name, draw in (('chanel-register', chanel), ('zeit-week', zeit), ('tomorrow-futures', tomorrow), ('career-crm', crm)):
    draw().convert('RGB').resize((1440, 900), Image.NEAREST).save(
        ROOT / f'assets/projects/previews/{name}.webp', lossless=True, method=6)
