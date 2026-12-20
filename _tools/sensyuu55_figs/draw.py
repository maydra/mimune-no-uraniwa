# -*- coding: utf-8 -*-
"""御言選集55「復帰の道」（1972年4月1日、パリ教会）の黒板の図（本文の「一三三ページの図」）を SVG に描き、003.html に入れる。

元の図は同じ講話の英語版 Process of Restoration (A)（tparents.org の SunMyungMoon-720401a.pdf）に載っている手書きの図。
スマホで字が読めるように横を縮め、字を大きくした。記号 A〜L は本文の D・E・F… に合わせて大文字にした。

    python -X utf8 _tools/sensyuu55_figs/draw.py    # 何度回してもよい
"""
import importlib.util
import pathlib
import re

_s = importlib.util.spec_from_file_location('ttfigs', pathlib.Path(__file__).resolve().parents[1] / 'touitusisou_figs/draw.py')
_m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)
U, ROOT, n = _m.U, _m.ROOT, _m.n

TITLE = '復帰の道（黒板の図）'
f = U('sensyuu55/zu133', 800, 372, TITLE, size=19, sw=1.8, head=10)
X = lambda v: v * .95 if v < 333 else 316 + (v - 333) * .62      # 元の図の横の位置 → この図
q = lambda *p: [X(v) if i % 2 == 0 else v * .95 for i, v in enumerate(p)]
el = lambda x, y, rx, ry, **k: f.E(X(x), y * .95, rx, ry, **k)
poly = lambda *p: 'M' + ' L'.join(f'{n(a)},{n(b)}' for a, b in zip(q(*p)[::2], q(*p)[1::2])) + ' Z'
ring = lambda x, y, rx, ry: f'M{n(x-rx)},{n(y)} a{rx},{ry} 0 1 0 {2*rx},0 a{rx},{ry} 0 1 0 {-2*rx},0 Z'

# 影（カインの側と、サタン世界）
for d in (poly(356, 186, 682, 195, 516, 272), ring(X(980), 183, 47, 127) + ring(X(980), 181, 33, 76)):
    f.lines.append(f'<path d="{d}" fill="#000" fill-opacity=".2" fill-rule="evenodd" stroke="none"/>')
# 堕落した父母 → カインとアベル → エサウとヤコブ → タマル
f.C(X(75), 166, 41); f.L(*q(32, 175, 312, 178)); f.pl(X(70), 148); f.mi(X(70), 188); f.C(X(119), 167, 12); f.C(X(119), 167, 4, fill='#000')
f.L(*q(125, 175, 225, 131, 322, 173)); f.L(*q(125, 177, 225, 227, 320, 188)); f.C(X(335), 172, 19)
f.L(*q(163, 160, 163, 195), a=3); f.L(*q(283, 158, 283, 202), a=3); f.L(*q(224, 134, 224, 224), dash=1)
f.L(*q(204, 142, 240, 217), a=1); f.L(*q(205, 216, 241, 141), a=1); f.L(*q(119, 190, 123, 246), w=1.2)
# イスラエルの歴史、アベル国家とカイン国家、キリスト教の歴史
f.L(*q(358, 174, 520, 103, 682, 187)); f.L(*q(358, 189, 516, 272, 682, 201)); f.L(*q(366, 184, 682, 194))
el(518, 187, 20, 80)
for y in (146, 229):
    for k in (1, .7, .4): el(517, y, 15 * k, 37 * k)
f.pl(X(578), 156); f.mi(X(578), 203); el(622, 182, 10, 7); el(654, 182, 10, 7); f.mi(X(622), 173, 4); f.pl(X(654), 173, 4)
# 四位基台から、天の国が広がる
el(694, 194, 6, 14); el(708, 194, 6, 14)
for p in ((722, 184, 1092, 15), (722, 190, 1088, 90), (722, 198, 1088, 293), (722, 204, 1088, 386)): f.L(*q(*p))
for x, rx, ry in ((765, 7, 18), (816, 13, 30), (875, 19, 46)): el(x, 193.5, rx, ry)
el(980, 193, 47, 127)
for k in (1, .72, .48, .24): el(979, 190, 25 * k, 68 * k)

for x, y, t in ((75, 98, 'アダム'), (75, 232, 'エバ'), (222, 112, 'カイン'), (212, 246, 'アベル'), (162, 128, '（Ｂ）'), (158, 223, '（Ｃ）'), (162, 98, 'Ⅰ'), (283, 98, 'Ⅱ'),
                (303, 138, 'エサウ'), (286, 236, 'ヤコブ'), (520, 78, 'アベル国家'), (516, 290, 'カイン国家'), (520, 54, '（Ｇ）'), (516, 314, '（Ｈ）'), (676, 266, '四位基台'), (676, 290, '（Ｊ）'),
                (915, 370, 'サタン世界'), (980, 300, '（Ｌ）')): f.T(X(x), y * .95, t)
f.T(0, 54, '（Ａ）堕落した父母', 17, 'start'); f.mt(X(128), 258, '出発点\n（母の胎内）', 17)
f.T(X(266), 189, '（Ｄ）', 17); f.T(X(335), 172, 'タマル', 17, hole=1); f.T(X(337), 207, '（Ｅ）')
f.mt(X(385), 92, '（Ｆ）\nイスラエル\nの歴史', 17); f.mt(X(668), 92, '（Ｉ）\nキリスト教\nの歴史', 17)
f.cap(TITLE, 19)

FIG = f'<figure class="book-fig"><img src="zu133.svg" alt="{TITLE}" width="800" height="{round(800 * (f.h + 10) / 810)}" loading="lazy"/></figure>'
CSS = '<link rel="stylesheet" href="../theme/pages/book-figs.css?v=202612201">'

if __name__ == '__main__':
    f.save()
    p = ROOT / 'sensyuu55/003.html'; s = p.read_bytes().decode('utf-8')
    strip = lambda t: re.sub(r'<[^>]+>', '', t); old = strip(s)
    s = re.sub(r'<figure class="book-fig">.*?</figure>', '', s)
    m = re.search(r'<br/>(\r?\n)　双子の兄弟の母はリベカでした', s)
    s = s[:m.start()] + FIG + s[m.start():]
    if 'book-figs.css' not in s: s = s.replace('</head>', CSS + '</head>', 1)
    assert strip(s) == old
    p.write_bytes(s.encode('utf-8'))
