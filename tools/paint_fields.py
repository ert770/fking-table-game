"""
用程式繪製場地的水墨山水圖（不需要 AI 額度）。

用法：
    pip install pillow numpy
    python tools/paint_fields.py            # 畫全部場地
    python tools/paint_fields.py zhange     # 只畫指定場地

輸出：packages/client/public/cards/fields/<id>.webp（1280×720）
每張圖由固定亂數種子產生，重跑結果相同；想換構圖就改 FIELDS 裡的 seed。
"""

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packages" / "client" / "public" / "cards" / "fields"
W, H = 1280, 720
SS = 1.5  # 超取樣倍率，畫完再縮小讓筆觸柔順
CW, CH = int(W * SS), int(H * SS)

PAPER = np.array([243, 236, 220], dtype=np.float32)
INK = np.array([28, 26, 23], dtype=np.float32)

ACCENT = {
    "fire": (184, 50, 42),
    "water": (47, 93, 124),
    "wind": (77, 122, 90),
    "thunder": (112, 74, 150),
    "gold": (190, 140, 40),
}

# 每個場地的構圖設定
#   layers: 山的層數；peak: 山勢尖銳度；top: 最遠山脊高度（0~1，越小越高）
#   tint: 主要點綴色；features: 特殊元素
FIELDS = {
    "zhange": dict(seed=11, layers=4, peak=1.6, top=0.22, tint="fire", features=["barren", "jade", "embers"]),
    "qingqiu": dict(seed=12, layers=5, peak=0.9, top=0.34, tint="wind", features=["green_hills", "pines", "mist"]),
    "danxue": dict(seed=13, layers=4, peak=1.8, top=0.2, tint="fire", features=["cinnabar", "sun", "clouds"]),
    "xiaoci": dict(seed=14, layers=4, peak=1.4, top=0.26, tint="fire", features=["smoke", "pass"]),
    "gonggong": dict(seed=15, layers=3, peak=0.8, top=0.4, tint="water", features=["marsh", "terrace", "mist"]),
    "yangshan": dict(seed=16, layers=4, peak=1.2, top=0.28, tint="water", features=["flood", "waves", "huts"]),
    "aoan": dict(seed=17, layers=4, peak=1.3, top=0.25, tint="water", features=["water", "mist", "pines"]),
    "guanshui": dict(seed=18, layers=3, peak=0.8, top=0.38, tint="water", features=["river_wide", "harvest", "moon"]),
    "yingshui": dict(seed=19, layers=4, peak=1.0, top=0.3, tint="water", features=["river", "reeds", "mist"]),
    "guishan": dict(seed=20, layers=4, peak=2.2, top=0.16, tint="wind", features=["wind", "mist"]),
    "yinshan": dict(seed=21, layers=5, peak=1.4, top=0.22, tint="wind", features=["dark_sky", "mist"]),
    "baimin": dict(seed=22, layers=3, peak=0.7, top=0.46, tint="wind", features=["plains", "wind", "grass"]),
    "fajiu": dict(seed=23, layers=3, peak=1.2, top=0.3, tint="wind", features=["sea", "waves", "pines"]),
    "nuchuang": dict(seed=24, layers=4, peak=1.1, top=0.28, tint="gold", features=["color_clouds", "pines", "sun"]),
    "liubo": dict(seed=25, layers=3, peak=1.5, top=0.32, tint="thunder", features=["sea", "storm", "lightning", "waves"]),
    "leize": dict(seed=26, layers=3, peak=0.9, top=0.42, tint="thunder", features=["storm", "lightning", "marsh"]),
    "xiongli": dict(seed=27, layers=3, peak=0.7, top=0.4, tint="thunder", features=["storm", "rain"]),
    "zhongshan": dict(seed=28, layers=4, peak=1.9, top=0.14, tint="thunder", features=["day_night", "moon", "sun"]),
    "gouwu": dict(seed=29, layers=4, peak=1.3, top=0.26, tint="gold", features=["withered", "barren", "mist"]),
}


# ───────────────────────── 基本工具 ─────────────────────────


class Canvas:
    def __init__(self):
        self.rgb = np.empty((CH, CW, 3), dtype=np.float32)
        self.rgb[:] = PAPER

    def paint(self, color, alpha):
        """以 alpha（0~1，形狀 CH×CW）把顏色疊上去"""
        a = np.clip(alpha, 0, 1)[..., None]
        self.rgb = self.rgb * (1 - a) + np.asarray(color, dtype=np.float32) * a

    def image(self) -> Image.Image:
        im = Image.fromarray(np.clip(self.rgb, 0, 255).astype(np.uint8), "RGB")
        return im.resize((W, H), Image.LANCZOS)


def noise2d(rng, scale_x, scale_y=None, octaves=3):
    """平滑的 2D 雜訊（0~1），以小陣列放大取得"""
    scale_y = scale_y or scale_x
    acc = np.zeros((CH, CW), dtype=np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        gx = max(2, int(CW / scale_x * 2**o))
        gy = max(2, int(CH / scale_y * 2**o))
        small = rng.random((gy, gx)).astype(np.float32)
        big = Image.fromarray((small * 255).astype(np.uint8), "L").resize((CW, CH), Image.BICUBIC)
        acc += np.asarray(big, dtype=np.float32) / 255 * amp
        total += amp
        amp *= 0.5
    return acc / total


def ridge1d(rng, n, octaves=5, base_freq=3.0):
    """碎形山脊曲線（0~1）"""
    xs = np.linspace(0, 1, n)
    acc = np.zeros(n)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        freq = base_freq * 2**o
        pts = rng.random(int(freq) + 3)
        px = np.linspace(0, 1, len(pts))
        acc += np.interp(xs, px, pts) * amp
        total += amp
        amp *= 0.5
    acc /= total
    # 平滑一下避免折線感
    k = max(3, n // 200)
    acc = np.convolve(np.pad(acc, k, mode="edge"), np.ones(k) / k, mode="same")[k:-k]
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)


def blur(alpha, radius):
    im = Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8), "L")
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius * SS)), dtype=np.float32) / 255


def mask_from_draw(fn):
    im = Image.new("L", (CW, CH), 0)
    fn(ImageDraw.Draw(im))
    return np.asarray(im, dtype=np.float32) / 255


YY, XX = np.mgrid[0:CH, 0:CW].astype(np.float32)


# ───────────────────────── 元素 ─────────────────────────


def paper_texture(c, rng):
    blot = noise2d(rng, 260, octaves=4)
    c.paint((214, 200, 170), (blot - 0.45).clip(0) * 0.35)
    grain = rng.random((CH, CW)).astype(np.float32)
    c.paint((120, 105, 80), (grain > 0.985) * 0.12)
    fibers = noise2d(rng, 6, 60, octaves=1)
    c.paint((200, 188, 160), (fibers - 0.6).clip(0) * 0.25)


def sky(c, rng, cfg):
    f = cfg["features"]
    tint = ACCENT[cfg["tint"]]
    if "dark_sky" in f or "storm" in f:
        clouds = noise2d(rng, 220, 90, octaves=4)
        top = np.clip(1 - YY / (CH * 0.55), 0, 1)
        c.paint(INK, (clouds * 0.55 + 0.15) * top * 0.75)
        if "storm" in f:
            c.paint(tint, (clouds - 0.4).clip(0) * top * 0.5)
    if "day_night" in f:
        night = np.clip((XX / CW - 0.45) * 3, 0, 1) * np.clip(1 - YY / (CH * 0.7), 0, 1)
        c.paint((40, 44, 70), night * 0.55)
    glow_x, glow_y = rng.uniform(0.25, 0.75) * CW, CH * 0.28
    glow = np.exp(-(((XX - glow_x) / (CW * 0.35)) ** 2 + ((YY - glow_y) / (CH * 0.3)) ** 2))
    c.paint(tint, glow * (0.16 if cfg["tint"] != "gold" else 0.22))


def sun_moon(c, rng, cfg):
    f = cfg["features"]
    if "sun" in f:
        x, y = (CW * 0.22, CH * 0.2) if "day_night" in f else (CW * rng.uniform(0.6, 0.8), CH * 0.18)
        r = CH * 0.07
        d = np.hypot(XX - x, YY - y)
        c.paint(ACCENT["fire"], np.clip((r - d) / (2 * SS), 0, 1) * 0.85)
        c.paint(ACCENT["fire"], np.exp(-((d / (r * 2.6)) ** 2)) * 0.18)
    if "moon" in f:
        x, y = (CW * 0.8, CH * 0.18) if "day_night" in f else (CW * rng.uniform(0.65, 0.85), CH * 0.17)
        r = CH * 0.055
        d = np.hypot(XX - x, YY - y)
        c.paint((250, 246, 232), np.clip((r - d) / (2 * SS), 0, 1) * 0.95)
        c.paint((250, 246, 232), np.exp(-((d / (r * 3)) ** 2)) * 0.35)


def mountains(c, rng, cfg):
    f = cfg["features"]
    n = cfg["layers"]
    tint = ACCENT[cfg["tint"]]
    for i in range(n):
        t = i / max(1, n - 1)  # 0 = 最遠，1 = 最近
        base = cfg["top"] + t * (0.62 - cfg["top"]) * 0.9
        amp = (0.32 - 0.12 * t) * (0.6 + 0.4 * cfg["peak"] / 2)
        r = ridge1d(rng, CW, base_freq=2.0 + i * 0.8)
        r = r ** cfg["peak"]
        h = (base + (1 - r) * amp) * CH
        if "plains" in f and i >= 1:
            h = (0.55 + 0.05 * t + (1 - r) * 0.04) * CH
        depth = YY - h[None, :]
        inside = depth > 0
        # 山頂濃、山腳淡入雲霧（水墨特徵）
        fade = 60 + 160 * (1 - t)
        body = np.exp(-np.clip(depth, 0, None) / (fade * SS)) * 0.85 + 0.15 * t
        strokes = noise2d(rng, 7, 90, octaves=2)  # 直向皴法筆觸
        tex = 0.85 + 0.25 * strokes
        density = (0.18 + 0.62 * t) * (0.55 if "plains" in f and i >= 1 else 1)
        alpha = np.where(inside, body * tex * density, 0)
        edge = np.where(inside, np.exp(-depth / (2.5 * SS)), 0) * (0.25 + 0.5 * t)
        col = INK.copy()
        if "cinnabar" in f and i >= 1:
            col = col * 0.5 + np.array(ACCENT["fire"]) * 0.5
        if "green_hills" in f and i >= 1:
            col = col * 0.55 + np.array(ACCENT["wind"]) * 0.45
        if "jade" in f and i == n - 1:
            col = col * 0.6 + np.array((70, 120, 100)) * 0.4
        c.paint(col, blur(alpha, 1.2))
        c.paint(INK, blur(edge, 0.6))
        # 層與層之間的雲霧
        if i < n - 1:
            band_y = h.mean() + CH * (0.05 + 0.04 * rng.random())
            mist = np.exp(-(((YY - band_y) / (CH * 0.05)) ** 2)) * noise2d(rng, 300, 60, octaves=3)
            c.paint(PAPER + 8, blur(mist * (0.75 if "mist" in f or "clouds" in f else 0.5), 6))
        # 點綴色淡染山頭
        c.paint(tint, alpha * 0.08 * (1 - t))


def water(c, rng, cfg):
    f = cfg["features"]
    tint = ACCENT[cfg["tint"]]
    if not any(k in f for k in ("water", "flood", "sea", "marsh", "river", "river_wide")):
        return
    level = {"sea": 0.66, "flood": 0.6, "river_wide": 0.68, "marsh": 0.7, "water": 0.7, "river": 0.74}
    y0 = CH * min(level[k] for k in level if k in f)
    below = YY > y0
    # 水面先蓋掉山腳
    c.paint(PAPER + 4, np.where(below, 0.9, 0))
    depth = np.clip((YY - y0) / (CH - y0), 0, 1)
    c.paint(tint, np.where(below, 0.08 + depth * 0.22, 0))
    # 水紋：一排排橫向筆觸
    lines = mask_from_draw(lambda d: _ripples(d, rng, y0, "waves" in f or "flood" in f))
    c.paint(INK, blur(lines, 0.8) * 0.55)
    if "marsh" in f or "reeds" in f:
        reeds = mask_from_draw(lambda d: _reeds(d, rng, y0, 70))
        c.paint(INK, blur(reeds, 0.5) * 0.7)


def _ripples(d, rng, y0, big):
    y = y0 + 8 * SS
    while y < CH:
        gap = (6 + (y - y0) / CH * 40) * SS
        for _ in range(int(rng.integers(3, 7))):
            x = rng.uniform(-50, CW)
            ln = rng.uniform(40, 220) * SS * (1 + (y - y0) / CH)
            amp = (6 if big else 2) * SS
            pts = [(x + k * ln / 10, y + math.sin(k * 0.9 + rng.random()) * amp) for k in range(11)]
            d.line(pts, fill=int(rng.uniform(120, 230)), width=max(1, int(SS * (1 + (y - y0) / CH * 2.5))))
        y += gap


def _river(d, rng):
    pts = []
    x = CW * rng.uniform(0.35, 0.6)
    for k in range(40):
        y = CH * (0.5 + k / 39 * 0.5)
        x += rng.normal(0, CW * 0.02) + math.sin(k / 4) * CW * 0.01
        pts.append((x, y))
    for i in range(len(pts) - 1):
        w = int((6 + i * 2.6) * SS)
        d.line([pts[i], pts[i + 1]], fill=255, width=w)


def _reeds(d, rng, y0, count):
    for _ in range(count):
        x = rng.uniform(0, CW)
        side = x < CW * 0.3 or x > CW * 0.7
        if not side:
            continue
        y = rng.uniform(y0 + 20 * SS, CH)
        h = rng.uniform(40, 130) * SS
        lean = rng.normal(0, 12) * SS
        d.line([(x, y), (x + lean, y - h)], fill=255, width=max(1, int(1.6 * SS)))
        d.ellipse([x + lean - 3 * SS, y - h - 10 * SS, x + lean + 3 * SS, y - h + 6 * SS], fill=200)


def pines(c, rng, cfg):
    if "pines" not in cfg["features"]:
        return
    left = rng.random() < 0.5
    base_x = CW * (0.1 if left else 0.8)
    # 前景山崖：上緣濃、往下淡出，加皴法筆觸
    edge = mask_from_draw(lambda d: d.polygon(_cliff(base_x), fill=255))
    top = np.argmax(edge > 0.5, axis=0).astype(np.float32)
    top[edge.max(axis=0) < 0.5] = CH
    depth = np.clip(YY - top[None, :], 0, None)
    cliff = edge * (np.exp(-depth / (70 * SS)) * 0.75 + 0.15) * (0.8 + 0.4 * noise2d(rng, 9, 70, octaves=2))
    c.paint(INK, blur(cliff, 1.5) * 0.85)
    c.paint(PAPER + 6, blur(edge * np.clip((YY - CH * 0.9) / (CH * 0.1), 0, 1), 8) * 0.6)
    # 松樹：先淡墨暈出樹冠，再用細筆畫松針
    for k in range(int(rng.integers(2, 4))):
        x = base_x + rng.uniform(-70, 130) * SS
        y = CH * 0.77 + rng.uniform(0, 25) * SS
        s = SS * rng.uniform(0.75, 1.05)
        wash = mask_from_draw(lambda d: _pine_crowns(d, x, y, s, rng, wash=True))
        c.paint(INK, blur(wash, 6) * 0.35)
        lines = mask_from_draw(lambda d: _pine_crowns(d, x, y, s, rng, wash=False))
        c.paint(INK, blur(lines, 0.5) * 0.9)


def _cliff(bx):
    return [(bx - 300 * SS, CH), (bx - 160 * SS, CH * 0.8), (bx - 40 * SS, CH * 0.745), (bx + 60 * SS, CH * 0.73),
            (bx + 200 * SS, CH * 0.8), (bx + 360 * SS, CH)]


def _pine_crowns(d, x, y, s, rng, wash):
    r = np.random.default_rng(int(x * 7 + y))  # 樹冠與枝幹用同一組亂數，兩次繪製位置一致
    top = (x + r.normal(0, 22) * s, y - 165 * s)
    if not wash:
        mid = ((x + top[0]) / 2 + r.normal(0, 14) * s, (y + top[1]) / 2)
        d.line([(x, y), mid, top], fill=255, width=max(2, int(6 * s)))
    for k in range(5):
        t = (k + 1) / 6
        cx = x + (top[0] - x) * t + r.choice([-1, 1]) * r.uniform(15, 45) * s
        cy = y + (top[1] - y) * t
        wdt = (78 - k * 10) * s
        if not wash:
            d.line([(x + (top[0] - x) * t, cy), (cx, cy + 4 * s)], fill=255, width=max(1, int(3 * s)))
        if wash:
            d.ellipse([cx - wdt, cy - 16 * s, cx + wdt, cy + 10 * s], fill=255)
            continue
        # 松針：扇形放射的短筆
        for _ in range(int(60 * (1 - k * 0.1))):
            px = cx + r.uniform(-wdt, wdt)
            py = cy + r.uniform(-10, 6) * s
            ang = r.uniform(-2.6, -0.5)
            ln = r.uniform(6, 14) * s
            d.line([(px, py), (px + math.cos(ang) * ln, py + math.sin(ang) * ln)], fill=255, width=max(1, int(1.4 * s)))


def _pine_unused(d, x, y, s, rng):
    # 樹幹：歪斜的墨線
    top = (x + rng.normal(0, 18) * s, y - 150 * s)
    d.line([(x, y), ((x + top[0]) / 2 + rng.normal(0, 10) * s, (y + top[1]) / 2), top], fill=255, width=max(2, int(7 * s)))
    # 松針：一層層的扁橢圓
    for k in range(6):
        ty = y - (40 + k * 22) * s
        cx = x + (top[0] - x) * (k / 6) + rng.normal(0, 20) * s
        wdt = (70 - k * 7) * s * rng.uniform(0.8, 1.2)
        d.ellipse([cx - wdt, ty - 10 * s, cx + wdt, ty + 8 * s], fill=int(rng.uniform(170, 240)))
        for _ in range(14):
            nx = cx + rng.uniform(-wdt, wdt)
            d.line([(nx, ty), (nx + rng.normal(0, 6) * s, ty + 10 * s)], fill=255, width=max(1, int(1.5 * s)))


def _pine_cluster(d, rng):
    left = rng.random() < 0.5
    # 前景山崖
    base_x = CW * (0.08 if left else 0.78)
    cliff = [(base_x - 260 * SS, CH), (base_x - 120 * SS, CH * 0.78), (base_x, CH * 0.72), (base_x + 180 * SS, CH * 0.8), (base_x + 330 * SS, CH)]
    d.polygon(cliff, fill=150)
    for k in range(int(rng.integers(2, 4))):
        _pine(d, base_x + rng.uniform(-60, 140) * SS, CH * 0.76 + rng.uniform(0, 30) * SS, SS * rng.uniform(0.7, 1.05), rng)


def withered(c, rng, cfg):
    if "withered" not in cfg["features"]:
        return

    def draw(d):
        for _ in range(4):
            x, y = rng.uniform(0.05, 0.95) * CW, CH * rng.uniform(0.78, 0.92)
            _branch(d, x, y, -math.pi / 2 + rng.normal(0, 0.15), 120 * SS * rng.uniform(0.7, 1.1), 7 * SS, rng, 5)

    c.paint(INK, blur(mask_from_draw(draw), 0.5) * 0.8)


def _branch(d, x, y, ang, ln, w, rng, depth):
    if depth == 0 or ln < 6:
        return
    x2, y2 = x + math.cos(ang) * ln, y + math.sin(ang) * ln
    d.line([(x, y), (x2, y2)], fill=255, width=max(1, int(w)))
    for s in (-1, 1):
        _branch(d, x2, y2, ang + s * rng.uniform(0.3, 0.7), ln * rng.uniform(0.55, 0.75), w * 0.65, rng, depth - 1)


def weather(c, rng, cfg):
    f = cfg["features"]
    tint = ACCENT[cfg["tint"]]
    if "rain" in f:
        m = mask_from_draw(lambda d: [d.line([(x := rng.uniform(-200, CW), y := rng.uniform(0, CH)), (x - 30 * SS, y + 90 * SS)], fill=int(rng.uniform(60, 160)), width=max(1, int(SS))) for _ in range(900)])
        c.paint(INK, m * 0.5)
    if "lightning" in f:
        m = mask_from_draw(lambda d: _bolt(d, rng))
        c.paint(tint, blur(m, 14) * 0.6)
        c.paint((250, 246, 255), blur(m, 1.2))
    if "wind" in f:
        m = mask_from_draw(lambda d: _swirls(d, rng))
        c.paint(INK, blur(m, 1) * 0.45)
    if "smoke" in f:
        for _ in range(3):
            x = rng.uniform(0.2, 0.8) * CW
            col = np.exp(-(((XX - x - (CH * 0.6 - YY) * 0.25) / (40 * SS)) ** 2)) * np.clip((CH * 0.62 - YY) / (CH * 0.5), 0, 1)
            c.paint(INK, blur(col * noise2d(rng, 80, octaves=3), 8) * 0.45)
    if "embers" in f:
        m = mask_from_draw(lambda d: [d.ellipse([x := rng.uniform(0, CW), y := rng.uniform(CH * 0.2, CH * 0.6), x + 4 * SS, y + 4 * SS], fill=255) for _ in range(70)])
        c.paint(ACCENT["fire"], blur(m, 1.5) * 0.9)
    if "color_clouds" in f or "clouds" in f:
        for col in ([ACCENT["fire"], ACCENT["gold"], ACCENT["water"], ACCENT["wind"]] if "color_clouds" in f else [(250, 246, 236)]):
            x, y = rng.uniform(0.15, 0.85) * CW, rng.uniform(0.12, 0.35) * CH
            blob = np.exp(-(((XX - x) / (CW * 0.16)) ** 2 + ((YY - y) / (CH * 0.06)) ** 2)) * noise2d(rng, 120, octaves=3)
            c.paint(col, blur(blob, 5) * (0.45 if "color_clouds" in f else 0.8))
    if "harvest" in f:
        band = np.exp(-(((YY - CH * 0.64) / (CH * 0.025)) ** 2))
        c.paint(ACCENT["gold"], band * noise2d(rng, 40, 8, octaves=2) * 0.6)
    if "grass" in f:
        m = mask_from_draw(lambda d: [d.line([(x := rng.uniform(0, CW), y := rng.uniform(CH * 0.72, CH)), (x + 22 * SS, y - rng.uniform(15, 45) * SS)], fill=int(rng.uniform(90, 200)), width=max(1, int(SS))) for _ in range(500)])
        c.paint(ACCENT["wind"], m * 0.55)
    if "jade" in f:
        m = mask_from_draw(lambda d: [d.ellipse([x := rng.uniform(0, CW), y := rng.uniform(CH * 0.75, CH * 0.97), x + rng.uniform(6, 14) * SS, y + rng.uniform(4, 9) * SS], fill=255) for _ in range(40)])
        c.paint((80, 140, 115), blur(m, 0.8) * 0.75)
    if "terrace" in f:
        def ter(d):
            x, y = CW * 0.62, CH * 0.69
            for k in range(4):
                wdt = (230 - k * 45) * SS
                d.rectangle([x - wdt / 2, y - (k + 1) * 22 * SS, x + wdt / 2, y - k * 22 * SS], fill=220)
            for k in (-1, 1):
                d.rectangle([x + k * 50 * SS - 6 * SS, y - 150 * SS, x + k * 50 * SS + 6 * SS, y - 88 * SS], fill=200)
            d.line([(x - 70 * SS, y - 150 * SS), (x + 70 * SS, y - 150 * SS)], fill=230, width=int(8 * SS))
        c.paint(INK, blur(mask_from_draw(ter), 1) * 0.6)
    if "huts" in f:
        def huts(d):
            for _ in range(5):
                x, y = rng.uniform(0.1, 0.9) * CW, CH * rng.uniform(0.6, 0.66)
                s = SS * rng.uniform(0.7, 1.1)
                d.polygon([(x - 34 * s, y), (x, y - 26 * s), (x + 34 * s, y)], fill=230)
                d.rectangle([x - 24 * s, y, x + 24 * s, y + 18 * s], fill=170)
        c.paint(INK, blur(mask_from_draw(huts), 0.8) * 0.55)
    if "crags" in f:
        def crags(d):
            for _ in range(3):
                x = rng.uniform(0.1, 0.9) * CW
                w = rng.uniform(50, 90) * SS
                top = CH * rng.uniform(0.35, 0.5)
                d.polygon([(x - w, CH), (x - w * 0.4, top + 40 * SS), (x, top), (x + w * 0.5, top + 60 * SS), (x + w, CH)], fill=200)
        cm = mask_from_draw(crags)
        top = np.argmax(cm > 0.5, axis=0).astype(np.float32)
        top[cm.max(axis=0) < 0.5] = CH
        fade = np.exp(-np.clip(YY - top[None, :], 0, None) / (120 * SS))
        c.paint(PAPER, blur(cm, 1.5) * 0.92)  # 石柱遮住後方的山
        c.paint(INK, blur(cm * (fade * 0.8 + 0.1) * (0.8 + 0.4 * noise2d(rng, 8, 60, octaves=2)), 1.2) * 0.7)
    if "pass" in f:
        def flags(d):
            for _ in range(6):
                x, y = rng.uniform(0.25, 0.75) * CW, CH * rng.uniform(0.48, 0.56)
                d.line([(x, y), (x, y - 40 * SS)], fill=255, width=int(2 * SS))
                d.polygon([(x, y - 40 * SS), (x + 22 * SS, y - 34 * SS), (x, y - 26 * SS)], fill=255)
        c.paint(ACCENT["fire"], blur(mask_from_draw(flags), 0.6) * 0.8)


def _bolt(d, rng):
    for _ in range(2):
        x, y = rng.uniform(0.25, 0.75) * CW, 0
        pts = [(x, y)]
        while y < CH * 0.62:
            y += rng.uniform(25, 60) * SS
            x += rng.normal(0, 28) * SS
            pts.append((x, y))
        d.line(pts, fill=255, width=int(4 * SS))
        for p in pts[2:-1:2]:
            d.line([p, (p[0] + rng.normal(0, 60) * SS, p[1] + rng.uniform(30, 80) * SS)], fill=200, width=int(2 * SS))


def _swirls(d, rng):
    for _ in range(9):
        cx, cy = rng.uniform(0, CW), rng.uniform(CH * 0.1, CH * 0.6)
        r0 = rng.uniform(20, 60) * SS
        pts = []
        for k in range(60):
            a = k / 60 * math.pi * 3
            r = r0 * (1 - k / 75)
            pts.append((cx + math.cos(a) * r + k * 3 * SS, cy + math.sin(a) * r * 0.5))
        d.line(pts, fill=255, width=max(1, int(2.2 * SS)))
        d.line([(pts[-1][0], pts[-1][1]), (pts[-1][0] + rng.uniform(120, 260) * SS, pts[-1][1] + rng.normal(0, 8) * SS)], fill=230, width=max(1, int(2 * SS)))


def vignette(c):
    d = np.hypot((XX - CW / 2) / (CW / 2), (YY - CH / 2) / (CH / 2))
    c.paint((200, 185, 150), np.clip(d - 0.75, 0, 1) * 0.5)


def paint(field_id: str, cfg: dict) -> Image.Image:
    rng = np.random.default_rng(cfg["seed"])
    c = Canvas()
    paper_texture(c, rng)
    sky(c, rng, cfg)
    sun_moon(c, rng, cfg)
    mountains(c, rng, cfg)
    water(c, rng, cfg)
    weather(c, rng, cfg)
    withered(c, rng, cfg)
    pines(c, rng, cfg)
    vignette(c)
    return c.image()


def main(ids):
    beasts = json.loads((ROOT / "packages/shared/src/data/beasts.json").read_text(encoding="utf-8"))
    known = {b["field"]["id"] for b in beasts}
    missing = known - FIELDS.keys()
    if missing:
        print("警告：以下場地沒有構圖設定：", ", ".join(sorted(missing)))
    OUT.mkdir(parents=True, exist_ok=True)
    for fid in ids or sorted(FIELDS):
        img = paint(fid, FIELDS[fid])
        img.save(OUT / f"{fid}.webp", "WEBP", quality=84, method=6)
        print("已畫好", fid)


if __name__ == "__main__":
    main(sys.argv[1:])
