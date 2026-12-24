#!/usr/bin/env python3
"""Genera los iconos PWA de NEXUS ENGINE v5.0 (PNG puro con zlib, sin dependencias)."""
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")


def png_bytes(width, height, rows):
    raw = b"".join(b"\x00" + row for row in rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def dist_seg(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    denom = vx * vx + vy * vy
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / denom)) if denom else 0.0
    dx, dy = px - (ax + t * vx), py - (ay + t * vy)
    return math.hypot(dx, dy)


def render(size, maskable=False, ss=2):
    S = size * ss
    pixels = []
    margin_l, margin_r = (0.36, 0.64) if maskable else (0.30, 0.70)
    top, bot = (0.33, 0.67) if maskable else (0.26, 0.74)
    w = 0.058 if maskable else 0.075
    left, right = margin_l, margin_r
    for y in range(S):
        v = (y + 0.5) / S
        for x in range(S):
            u = (x + 0.5) / S
            r = 7 + 14 * (1 - v)
            g = 11 + 22 * (1 - v)
            b = 22 + 44 * (1 - v)
            glow = max(0.0, 1 - math.hypot(u - 0.15, v - 0.1) / 0.85)
            r += 8 * glow
            g += 48 * glow
            b += 64 * glow
            # halo behind the letter
            halo = max(0.0, 1 - math.hypot(u - 0.5, v - 0.5) / 0.42)
            r += 4 * halo
            g += 18 * halo
            b += 26 * halo
            in_left = (abs(u - (left + w / 2)) <= w / 2) and top <= v <= bot
            in_right = (abs(u - (right - w / 2)) <= w / 2) and top <= v <= bot
            in_diag = dist_seg(u, v, left + w * 0.25, top + w * 0.15, right - w * 0.25, bot - w * 0.15) <= w * 0.55
            if in_left or in_right or in_diag:
                t = max(0.0, min(1.0, (v - top) / (bot - top)))
                r, g, b = 34 + t * 20, 211, 238 - t * 90
            pixels.append((min(255, int(r)), min(255, int(g)), min(255, int(b))))
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            rs = gs = bs = 0
            for dy in range(ss):
                base = (y * ss + dy) * S + x * ss
                for dx in range(ss):
                    rr, gg, bb = pixels[base + dx]
                    rs += rr
                    gs += gg
                    bs += bb
            n = ss * ss
            row += bytes((rs // n, gs // n, bs // n))
        rows.append(bytes(row))
    return png_bytes(size, size, rows)


def main():
    os.makedirs(OUT, exist_ok=True)
    targets = [("icon-192.png", 192, False), ("icon-512.png", 512, False), ("icon-512-maskable.png", 512, True)]
    for name, size, maskable in targets:
        data = render(size, maskable=maskable, ss=2)
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(data)
        print(f"OK {name} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
