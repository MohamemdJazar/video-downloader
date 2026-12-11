"""Generates the app icon (play button + download arrow). Needs Pillow:  python scripts/make_icons.py"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 2048  # supersampled canvas
A, B = (124, 58, 237), (244, 63, 94)  # violet -> rose


def lerp(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def gradient(size, c1, c2):
    g = Image.linear_gradient('L').resize((size, size)).rotate(45, expand=False)  # diagonal ramp
    ramp = Image.linear_gradient('L').resize((size, size))
    out = Image.new('RGB', (size, size))
    px_r, px_o = ramp.load(), out.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px_o[x, y] = lerp(c1, c2, t)
    return out


def symbol(size, color_play=(255, 255, 255, 255), arrow=(244, 63, 94, 255)):
    """White rounded play triangle with a download arrow cut into it. Centered in `size`."""
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = size / 2, size / 2
    r = size * 0.30
    tri = [(cx - r * 0.85, cy - r * 1.05), (cx - r * 0.85, cy + r * 1.05), (cx + r * 1.15, cy)]
    d.polygon(tri, fill=color_play)
    w = int(size * 0.07)  # rounding of the corners
    d.line(tri + [tri[0]], fill=color_play, width=w, joint='curve')
    for p in tri:
        d.ellipse((p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2), fill=color_play)
    # arrow inside the triangle
    ax, aw = cx - r * 0.12, int(size * 0.062)
    top, bot, head = cy - r * 0.55, cy + r * 0.38, r * 0.34
    d.line((ax, top, ax, bot), fill=arrow, width=aw)
    d.line((ax - head, bot - head, ax, bot), fill=arrow, width=aw)
    d.line((ax + head, bot - head, ax, bot), fill=arrow, width=aw)
    for p in [(ax, top), (ax - head, bot - head), (ax + head, bot - head), (ax, bot)]:
        d.ellipse((p[0] - aw / 2, p[1] - aw / 2, p[0] + aw / 2, p[1] + aw / 2), fill=arrow)
    return layer


def make_full():
    bg = gradient(S, A, B).convert('RGBA')
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((S * 0.15, S * 0.0, S * 0.95, S * 0.8), fill=(255, 255, 255, 60))
    bg = Image.alpha_composite(bg, glow.filter(ImageFilter.GaussianBlur(S * 0.08)))
    # soft shadow under the symbol
    sym = symbol(S)
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    shadow.paste((60, 0, 90, 110), mask=sym.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(S * 0.02)).transform((S, S), Image.AFFINE, (1, 0, 0, 0, 1, -S * 0.012))
    bg = Image.alpha_composite(bg, shadow)
    bg = Image.alpha_composite(bg, sym)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.22), fill=255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(bg, (0, 0), mask)
    return out.resize((1024, 1024), Image.LANCZOS)


def make_adaptive():
    # foreground only, symbol inside the 66% safe zone; background colour is set in app.json
    sym = symbol(S)
    small = sym.resize((int(S * 0.62), int(S * 0.62)), Image.LANCZOS)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    out.paste(small, ((S - small.width) // 2, (S - small.height) // 2), small)
    return out.resize((1024, 1024), Image.LANCZOS)


if __name__ == '__main__':
    full = make_full()
    for p in ('mobile/assets/icon.png', 'desktop/build/icon.png'):
        os.makedirs(os.path.dirname(os.path.join(ROOT, p)), exist_ok=True)
        full.save(os.path.join(ROOT, p))
    full.save(os.path.join(ROOT, 'desktop/build/icon.ico'), sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
    make_adaptive().save(os.path.join(ROOT, 'mobile/assets/adaptive-icon.png'))
    print('icons written')
