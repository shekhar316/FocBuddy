"""Generates the extension icons (no dependencies). Run: python3 tools/make_icons.py"""
import math
import os
import struct
import zlib


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def make(size, path):
    raw = bytearray()
    r = size * 0.22
    th = 0.075
    for y in range(size):
        raw.append(0)
        for x in range(size):
            cx = min(max(x + .5, r), size - r)
            cy = min(max(y + .5, r), size - r)
            if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 > r * r:
                raw += bytes([0, 0, 0, 0])
                continue
            t = (x + y) / (2 * size)
            col = [99 + (168 - 99) * t, 102 + (85 - 102) * t, 241 + (247 - 241) * t]
            nx, ny = (x + .5) / size, (y + .5) / size
            d = min(seg_dist(nx, ny, .28, .30, .50, .50),
                    seg_dist(nx, ny, .50, .50, .28, .70),
                    seg_dist(nx, ny, .56, .70, .74, .70))
            a = max(0, min(1, (th - d) * size * 0.8 + 0.5))
            col = [c * (1 - a) + 255 * a for c in col]
            raw += bytes([int(col[0]), int(col[1]), int(col[2]), 255])

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) \
        + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons')
os.makedirs(out, exist_ok=True)
for s in (16, 48, 128):
    make(s, os.path.join(out, f'icon{s}.png'))
