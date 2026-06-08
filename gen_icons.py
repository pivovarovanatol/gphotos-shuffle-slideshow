#!/usr/bin/env python3
"""Generate the extension's PNG icons (no third-party deps).

Draws a rounded indigo square with a white "play" triangle, anti-aliased via
supersampling. Run: python3 gen_icons.py
"""
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icons")
os.makedirs(OUT, exist_ok=True)

BG = (99, 102, 241)   # indigo-500
FG = (255, 255, 255)  # white


def inside_round_rect(x, y, n, radius):
    r = radius
    cx = min(max(x, r), n - r)
    cy = min(max(y, r), n - r)
    dx, dy = x - cx, y - cy
    return dx * dx + dy * dy <= r * r


def inside_triangle(x, y, n):
    x0, y0 = 0.36 * n, 0.30 * n
    x1, y1 = 0.36 * n, 0.70 * n
    x2, y2 = 0.70 * n, 0.50 * n

    def s(ax, ay, bx, by, cx, cy):
        return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy)

    d1 = s(x, y, x0, y0, x1, y1)
    d2 = s(x, y, x1, y1, x2, y2)
    d3 = s(x, y, x2, y2, x0, y0)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def sample(x, y, n):
    if not inside_round_rect(x, y, n, 0.20 * n):
        return (0, 0, 0, 0)
    if inside_triangle(x, y, n):
        return (FG[0], FG[1], FG[2], 255)
    return (BG[0], BG[1], BG[2], 255)


def render(n, ss=4):
    px = []
    cnt = ss * ss
    for j in range(n):
        for i in range(n):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = i + (sx + 0.5) / ss
                    y = j + (sy + 0.5) / ss
                    sr, sg, sb, sa = sample(x, y, n)
                    r += sr * sa
                    g += sg * sa
                    b += sb * sa
                    a += sa
            if a > 0:
                px.append((round(r / a), round(g / a), round(b / a), round(a / cnt)))
            else:
                px.append((0, 0, 0, 0))
    return px


def write_png(path, n, px):
    def chunk(typ, data):
        c = typ + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    raw = bytearray()
    for j in range(n):
        raw.append(0)  # filter type 0
        for i in range(n):
            raw += bytes(px[j * n + i])
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0)  # 8-bit RGBA
    idat = zlib.compress(bytes(raw), 9)
    with open(path, "wb") as f:
        f.write(sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b""))


if __name__ == "__main__":
    for n in (16, 48, 128):
        write_png(os.path.join(OUT, "icon%d.png" % n), n, render(n))
        print("wrote icon%d.png" % n)
