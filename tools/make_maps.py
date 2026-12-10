#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""지점 위치 지도 이미지 생성 (정적 PNG)

실시간 지도 iframe 대신 OpenStreetMap 타일을 미리 받아 한 장으로 붙인다.
로딩이 빠르고, 어떤 환경에서도 깨지지 않는다. 위치가 바뀌면 다시 실행：

    python3 tools/make_maps.py
결과: assets/map-<지점 id>.png
"""
import json
import math
import os
import urllib.request

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ZOOM = 16
W, H = 720, 400
UA = "ggulphone-web/1.0 (store homepage map preview)"


def deg2xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    lat_r = math.radians(lat)
    y = (1.0 - math.log(math.tan(lat_r) + 1 / math.cos(lat_r)) / math.pi) / 2.0 * n
    return x, y


def fetch(z, x, y, cache):
    if (z, x, y) in cache:
        return cache[(z, x, y)]
    url = f"https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=25) as r:
        data = r.read()
    path = os.path.join("/workspace/.tmp/tiles", f"{z}_{x}_{y}.png")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    img = Image.open(path).convert("RGB")
    cache[(z, x, y)] = img
    return img


def make(branch_id, lat, lon):
    cache = {}
    fx, fy = deg2xy(lat, lon, ZOOM)
    # 필요한 타일 범위
    x0 = int(fx * 256 - W / 2) // 256
    y0 = int(fy * 256 - H / 2) // 256
    x1 = int(fx * 256 + W / 2) // 256
    y1 = int(fy * 256 + H / 2) // 256
    canvas = Image.new("RGB", ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256), (242, 242, 247))
    for tx in range(x0, x1 + 1):
        for ty in range(y0, y1 + 1):
            canvas.paste(fetch(ZOOM, tx, ty, cache), ((tx - x0) * 256, (ty - y0) * 256))

    left = int(fx * 256) - x0 * 256 - W // 2
    top = int(fy * 256) - y0 * 256 - H // 2
    img = canvas.crop((left, top, left + W, top + H)).convert("RGBA")

    # 마커(허니 골드 원 + 흰 테두리)
    d = ImageDraw.Draw(img, "RGBA")
    cx, cy = W // 2, H // 2
    d.ellipse([cx - 13, cy - 13, cx + 13, cy + 13], fill=(246, 168, 0, 60))
    d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=(217, 119, 6, 255), outline=(255, 255, 255, 255), width=3)

    out = os.path.join(ROOT, "assets", f"map-{branch_id}.png")
    img.convert("RGB").save(out, optimize=True, quality=88)
    print(f"{out} ({os.path.getsize(out) // 1024} KB)")


def main():
    site = json.load(open(os.path.join(ROOT, "site.json"), encoding="utf-8"))
    for b in site["branches"]:
        make(b["id"], b["lat"], b["lng"])


if __name__ == "__main__":
    main()
