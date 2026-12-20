# -*- coding: utf-8 -*-
"""宗族的メシヤ 第二章「祝福時代開門」の図1〜4 を SVG に描き、0903030068.html に入れる。

元の図は日本語の本（光言社）の紙面の写真を見て描いた。位置と線の重なり方は紙面に合わせた。

    python -X utf8 _tools/souzokutekimesiya_figs/draw.py    # 何度回してもよい
"""
import importlib.util
import pathlib
import re

_s = importlib.util.spec_from_file_location('ttfigs', pathlib.Path(__file__).resolve().parents[1] / 'touitusisou_figs/draw.py')
_m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)
U, ROOT = _m.U, _m.ROOT
ALT = {1: '図1　偽の父母と36億の堕落世界、真の父母（再び来て）と善なる世界', 2: '図2　縦的に神、横的にアダム・エバ・天使長',
       3: '図3　偽の父母と36億の堕落世界、真の父母（真の父母宗教時代）', 4: '図4　アダムとエバから天（天使長）へ、天から神へ'}
figs = {}


def new(k, w, h): figs[k] = f = U(f'souzokutekimesiya/zu{k}', w, h, ALT[k], size=20, sw=1.8, head=11); return f


def dia(f, cx, r, d):
    """上下に2つ並んだ四位基台。d=半分の幅。まん中の丸（半径 r）の中は線を消す"""
    top, mid, bot = 11, 11 + d * 2, 11 + d * 4
    g = r * .7071
    f.L(cx - g, mid - g, cx - d, top + d, cx, top, cx + d, top + d, cx + g, mid - g)
    f.L(cx - g, mid + g, cx - d, mid + d, cx, bot, cx + d, mid + d, cx + g, mid + g)
    for x, y in ((cx, top), (cx - d, top + d), (cx + d, top + d), (cx, mid), (cx - d, mid + d), (cx + d, mid + d), (cx, bot)): f.C(x, y, 11, fill='#000')
    return top, mid, bot


# 図1
f = new(1, 400, 422); cx, d = 180, 100; t, m, b = dia(f, cx, 24, d); f.C(cx, m, 24)
f.C(cx, t + d, 55); f.L(cx - d, t + d, cx - 55, t + d); f.L(cx + 55, t + d, cx + d, t + d); f.mt(cx, t + d, '36億の\n堕落世界')
f.T(cx + 48, t + 10, '偽の父母', at='start'); f.mt(cx + 48, m, '真の父母\n（再び来て）', at='start'); f.T(cx, m + d, '善なる世界')

# 図2
f = new(2, 400, 503); R = 42
x1, x2, x3, y = 76, 211, 318, 388                                    # 天使長・エバ・アダム
f.C(x3, R, R); f.T(x3, R, '神', 24); f.L(50, y - R, x3, y - R)
for x, dx in ((x1 + 20, -14), (x2 + 9, -6), (x3, 0)): f.L(x3 + dx, R + (R * R - dx * dx) ** .5, x, y - R)
for x, s in ((x1, '天使長'), (x2, 'エバ'), (x3, 'アダム')): f.C(x, y, R); f.T(x, y, s)
f.E(269, y, 114, 83); f.E(196, y + 1, 173, 90); f.E(200, y, 200, 115)
f.V(x3 + 24, 205, '縦的', 24); f.T(48, 262, '横的')

# 図3
f = new(3, 420, 422); cx, d = 200, 100; t, m, b = dia(f, cx, 25, d); f.C(cx, m, 18, 25)
f.L(cx - d, t + d, cx + d, t + d); f.T(cx, t + d - 17, '36億の'); f.T(cx, t + d + 17, '堕落世界')
f.T(cx + 48, t + 10, '偽の父母', at='start'); f.T(cx + 48, m, '真の父母', at='start'); f.mt(cx - 34, m, '〈真の父母\n宗教時代〉', at='end')

# 図4（「天」は天使長）
f = new(4, 260, 500); cx = 130; R = 34
f.C(cx, R, R); f.T(cx, R, '神', 24); f.C(cx, 230, R); f.T(cx, 230, '天', 24)
f.L(cx, 2 * R, cx, 230 - R); f.L(cx, 230 + R, cx, 398)
for x, s in ((76, 'アダム'), (184, 'エバ')): f.C(x, 446, 40); f.T(x, 446, s)
f.P('M130,398 C50,398 28,410 28,447 C28,484 50,496 130,496 C210,496 232,484 232,447 C232,410 210,398 130,398 Z')
f.P('M158,196 Q196,128 168,58', 1); f.P('M64,392 Q60,320 102,262', 1)

CSS = '<link rel="stylesheet" href="../theme/pages/book-figs.css?v=202612201">'

if __name__ == '__main__':
    p = ROOT / 'souzokutekimesiya/0903030068.html'; s = p.read_bytes().decode('utf-8')
    strip = lambda t: re.sub(r'<[^>]+>', '', t); old = strip(s)
    s = re.sub(r'<figure class="book-fig">.*?</figure>', '', s)
    for k, f in figs.items():
        f.cap(f'（図{k}）', 19); f.save()
        i = s.index('\r\n<p>', s.index(f'（図{k}参照）'))            # その段落のすぐ後ろ
        s = s[:i] + f'<figure class="book-fig"><img src="zu{k}.svg" alt="{ALT[k]}" width="{f.w}" height="{round(f.w * (f.h + 10) / (f.w + 10))}" loading="lazy"/></figure>' + s[i:]
    if 'book-figs.css' not in s: s = s.replace('</head>', CSS + '</head>', 1)
    assert strip(s) == old
    p.write_bytes(s.encode('utf-8'))
