"""Recorta los cinco objetos de Nuestro Libro de sus fotografías (fondo transparente).

    pip install opencv-python-headless numpy pillow
    python frontend/scripts/recortar_objetos.py

Cada contorno está trazado a mano sobre la foto de 900x900; GrabCut ajusta el borde dentro de una franja estrecha.
"""
import math
import os
import random

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "tertulia")
OUT = os.path.join(HERE, "objetos")


def photo(name):
    return Image.open(os.path.join(HERE, name + ".webp")).convert("RGB")


def poly_mask(points, size=(900, 900)):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(points, fill=255)
    return np.array(m)


def cut(im, points, band=7, refine=True, extra=()):
    """RGBA of `im` inside the outline; `extra` are thin parts (cords, wire) added as drawn."""
    base = poly_mask(points)
    alpha = base
    if refine:
        k = np.ones((band * 2 + 1,) * 2, np.uint8)
        gc = np.full(base.shape, cv2.GC_BGD, np.uint8)
        gc[cv2.dilate(base, k) > 0] = cv2.GC_PR_BGD
        gc[base > 0] = cv2.GC_PR_FGD
        gc[cv2.erode(base, k) > 0] = cv2.GC_FGD
        cv2.setRNGSeed(7)
        cv2.grabCut(cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR), gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 5, cv2.GC_INIT_WITH_MASK)
        alpha = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    for e in extra:
        alpha = np.maximum(alpha, poly_mask(e))
    # un píxel hacia dentro y borde suave: sin halo del fondo
    alpha = cv2.erode(alpha, np.ones((3, 3), np.uint8))
    out = im.convert("RGBA")
    out.putalpha(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.8)))
    return out


def save(img, name):
    img = img.crop(img.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox())
    img.thumbnail((640, 640), Image.LANCZOS)
    img.save(os.path.join(OUT, name + ".webp"), "WEBP", quality=88, method=6)
    print(name, img.size)


def jagged(points, step=26, amp=5, seed=3):
    """Breaks straight edges into the irregular line of hewn stone."""
    rnd, out = random.Random(seed), []
    for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]):
        length = math.hypot(x2 - x1, y2 - y1) or 1
        n = max(1, int(length // step))
        nx, ny = (y1 - y2) / length, (x2 - x1) / length
        for i in range(n):
            d = rnd.uniform(-amp, amp) if i else 0
            out.append((x1 + (x2 - x1) * i / n + nx * d, y1 + (y2 - y1) * i / n + ny * d))
    return out


def entrada():
    # el portal: jambas, dintel, farol, hiedra y peldaño, como una pieza de piedra tallada
    stone = [(196, 120), (232, 88), (330, 66), (420, 30), (520, 44), (610, 28), (700, 52), (790, 60), (850, 130), (868, 260),
             (846, 372), (826, 470), (850, 560), (818, 640), (832, 742), (800, 806), (812, 846), (660, 866), (230, 870),
             (188, 838), (206, 740), (194, 640), (214, 540), (196, 430), (220, 330), (192, 230)]
    save(cut(photo("entrada"), jagged(stone), refine=False), "entrada")


def libro():
    book = [(68, 180), (300, 186), (420, 192), (440, 198), (560, 190), (640, 184), (810, 180), (815, 196), (838, 200), (842, 330),
            (852, 560), (858, 700), (828, 708), (700, 704), (540, 700), (462, 692), (440, 704), (415, 704), (300, 702), (200, 708),
            (62, 710), (58, 700), (24, 694), (22, 560), (28, 420), (30, 192), (66, 190)]
    ribbons = [
        [(428, 702), (444, 704), (436, 722), (410, 748), (384, 794), (366, 798), (372, 776), (404, 734)],
        [(424, 186), (446, 176), (470, 172), (540, 180), (558, 150), (566, 156), (548, 188), (500, 192), (440, 192)],
        [(838, 420), (868, 396), (878, 380), (886, 384), (878, 420), (898, 430), (900, 470), (876, 476), (898, 520), (886, 528), (862, 490), (838, 500)],
    ]
    im = photo("libro")
    save(cut(im, book, band=6, extra=ribbons), "libro")


def quill(size):
    """A goose quill, drawn: vane, barbs, shaft and nib."""
    s = 4
    w, h = size
    q = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(q)
    tip, end = (w * 0.06, h * 0.92), (w * 0.96, h * 0.08)
    ctrl = (w * 0.45, h * 0.38)

    def at(t):
        return tuple(((1 - t) ** 2 * tip[i] + 2 * (1 - t) * t * ctrl[i] + t ** 2 * end[i]) * s for i in range(2))

    rnd = random.Random(11)
    for i in range(240):
        t = 0.24 + 0.76 * i / 240
        x, y = at(t)
        x2, y2 = at(min(1, t + 0.01))
        a = math.atan2(y2 - y, x2 - x)
        spread = math.sin(math.pi * min(1, (t - 0.24) / 0.76) ** 0.75) * h * 0.13 * s
        for side, turn in ((1, 0.75), (-1, 0.65)):
            ang = a + side * turn
            ln = spread * rnd.uniform(0.8, 1.12) * (1 if side > 0 else 0.75)
            tone = rnd.randint(-14, 14)
            d.line([(x, y), (x + math.cos(ang) * ln, y + math.sin(ang) * ln)], fill=(214 + tone, 198 + tone, 170 + tone, 255), width=2 * s)
    d.line([at(i / 60) for i in range(61)], fill=(116, 86, 52, 255), width=3 * s, joint="curve")
    d.line([at(i / 60) for i in range(8)], fill=(52, 36, 22, 255), width=4 * s)
    return q.resize((w, h), Image.LANCZOS)


def carta():
    env = [(103, 309), (688, 169), (700, 196), (752, 368), (808, 580), (790, 590), (600, 625), (556, 600), (520, 622), (505, 660),
           (204, 738), (196, 720), (150, 520), (118, 368)]
    one = cut(photo("carta"), env, band=6)
    one = one.crop(one.getbbox())
    # un fajo: las de debajo, giradas y en sombra, con su canto
    w, h = one.size
    stack = Image.new("RGBA", (w + 190, h + 150), (0, 0, 0, 0))
    for angle, dx, dy, light in ((9, 40, 66, 0.56), (-6, 34, 46, 0.7), (4, 50, 26, 0.84), (0, 52, 8, 1.0)):
        sheet = ImageEnhance.Brightness(one).enhance(light) if light < 1 else one
        sheet = sheet.rotate(angle, resample=Image.BICUBIC, expand=True)
        layer = Image.new("RGBA", stack.size, (0, 0, 0, 0))
        layer.paste(sheet, (dx - (sheet.width - w) // 2 + 20, dy - (sheet.height - h) // 2 + 30))
        shade = Image.new("RGBA", stack.size, (20, 8, 2, 0))
        shade.putalpha(layer.getchannel("A").point(lambda a: int(a * 0.55)).filter(ImageFilter.GaussianBlur(9)))
        stack.alpha_composite(shade, (0, 8))
        stack.alpha_composite(layer)
    pen = quill((300, 320))
    shade = Image.new("RGBA", pen.size, (20, 8, 2, 0))
    shade.putalpha(pen.getchannel("A").point(lambda a: int(a * 0.5)).filter(ImageFilter.GaussianBlur(6)))
    at = (stack.width - 305, stack.height - 330)
    stack.alpha_composite(shade, (at[0] - 6, at[1] + 12))
    stack.alpha_composite(pen, at)
    save(stack, "carta")


def citas():
    im = photo("citas")
    olive = [(38, 292), (50, 262), (80, 236), (110, 214), (170, 206), (230, 208), (292, 240), (330, 254), (372, 290), (384, 320),
             (372, 350), (330, 368), (300, 380), (262, 362), (224, 376), (205, 398), (184, 398), (172, 372), (130, 366), (100, 350), (62, 330)]
    tree = cut(im, olive, band=9)
    tree = tree.crop(tree.getbbox())
    tree = ImageEnhance.Contrast(tree).enhance(1.45)
    tree = ImageEnhance.Brightness(tree).enhance(0.78)
    # el suelo del diorama: un disco de hierba con la manta, y su corte de tierra
    W, H = 900, 760
    top = Image.new("L", (900, 900), 0)
    ImageDraw.Draw(top).ellipse((55, 440, 865, 890), fill=255)
    ground = im.convert("RGBA")
    ground.putalpha(top.filter(ImageFilter.GaussianBlur(1.2)))
    disc = ground.crop((55, 440, 865, 890))
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    y0 = 250
    d = ImageDraw.Draw(out)
    for i in range(56, -1, -2):
        k = 1 - i / 80
        d.ellipse((45, y0 + i, 855, y0 + 450 + i), fill=(int(92 * k), int(60 * k), int(34 * k), 255))
    rnd = random.Random(5)
    for _ in range(260):  # piedrecillas y raíces en el corte
        a = rnd.uniform(0.02, math.pi - 0.02)
        x, y = 450 + 404 * math.cos(a), y0 + 225 + 225 * math.sin(a) + rnd.uniform(5, 50)
        r, tone = rnd.uniform(2, 6), rnd.randint(50, 130)
        d.ellipse((x - r, y - r * 0.7, x + r, y + r * 0.7), fill=(tone, int(tone * 0.75), int(tone * 0.5), 255))
    trees = []
    for scale, flip, x in ((1.05, False, 96), (0.9, True, 500)):
        t = tree.resize((int(tree.width * scale), int(tree.height * scale)), Image.LANCZOS)
        trees.append((t.transpose(Image.FLIP_LEFT_RIGHT) if flip else t, x))
    out.alpha_composite(disc, (45, y0))
    d = ImageDraw.Draw(out)
    for t, x in trees:  # troncos plantados en la hierba, y encima las copas
        cx, foot = x + t.width // 2, y0 + 78
        d.ellipse((cx - 46, foot - 10, cx + 52, foot + 16), fill=(24, 30, 10, 255))
        d.polygon([(cx - 8, y0 - 70), (cx + 9, y0 - 70), (cx + 12, foot - 12), (cx + 27, foot + 6), (cx + 4, foot), (cx - 6, foot + 8), (cx - 12, foot - 2), (cx - 28, foot + 5), (cx - 13, foot - 14)], fill=(58, 40, 25, 255))
        d.line([(cx - 2, y0 - 34), (cx - 34, y0 - 74)], fill=(58, 40, 25, 255), width=7)
        d.line([(cx + 3, y0 - 44), (cx + 36, y0 - 80)], fill=(58, 40, 25, 255), width=6)
        out.alpha_composite(t, (x, y0 - 40 - t.height))
    d = ImageDraw.Draw(out)
    for _ in range(900):  # hierba que sobresale del borde
        a = rnd.uniform(0, math.tau)
        x, y = 450 + 403 * math.cos(a), y0 + 225 + 223 * math.sin(a)
        ln, g = rnd.uniform(8, 24), rnd.randint(-20, 30)
        d.line([(x, y), (x + rnd.uniform(-7, 7), y - ln)], fill=(96 + g, 106 + g, 40 + g // 2, 255), width=2)
        if rnd.random() < 0.06:
            d.ellipse((x - 4, y - ln - 4, x + 4, y - ln + 4), fill=(188, 52, 62, 255))
    save(out, "citas")


def archivo():
    chest = [(222, 62), (246, 44), (296, 50), (500, 88), (660, 118), (804, 146), (848, 152), (846, 196), (836, 210), (796, 476),
             (780, 486), (778, 520), (752, 620), (728, 690), (668, 746), (662, 860), (644, 868), (598, 862), (470, 812), (300, 748),
             (116, 692), (76, 680), (58, 548), (60, 536), (98, 500), (202, 420), (206, 404), (256, 266), (252, 340), (228, 100)]
    save(cut(photo("archivo"), chest, band=7), "archivo")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for make in (entrada, libro, carta, citas, archivo):
        make()
