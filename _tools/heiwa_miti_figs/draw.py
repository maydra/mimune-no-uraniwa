# -*- coding: utf-8 -*-
"""平和への道 第四章の「（図：省略）」（マルクスの三次の心理的撃発と思想の変遷）を SVG に描き、chapter_4.html に入れる。

元の図は、統一思想研究院の「勝共理論」講義資料『マルクスの人間疎外論』（PDF、28〜31枚目）に4つに分けて載っている。
  http://web.archive.org/web/2012id_/http://www.utitokyo.sakura.ne.jp/uti-index-gaiyou01-siryou01-ningen-sogai001-01.pdf
本文の順のとおり、下から上へ1枚につないだ（分かれ目の矢印はこちらで足した）。
本文の「（図：省略）」の字は、マーカーの位置をずらさないように残し、見えなくするだけにした。

    python -X utf8 _tools/heiwa_miti_figs/draw.py    # 何度回してもよい
"""
import importlib.util
import math
import pathlib
import re

_s = importlib.util.spec_from_file_location('ttfigs', pathlib.Path(__file__).resolve().parents[1] / 'touitusisou_figs/draw.py')
_m = importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)
U, ROOT, n = _m.U, _m.ROOT, _m.n

TITLE = 'マルクスの心理的撃発と思想の変遷'
W, CX = 460, 230
# 上から。s=ぎざぎざの形、ほかは四角。右の字は、その矢印のわきに書く
ROWS = [('「資本主義の最期」を宣言\n（『資本論』）', ''), ('共産主義とは暴力的な社会革命である\n（『共産党宣言』）', ''), ('最後の解決は肉体対肉体の衝突\n（『哲学の貧困』）', ''),
        ('現存する世界の革命\n（『ドイツ・イデオロギー』）', 'ブリュッセルへ亡命'), ('s第三の心理的撃発', ''), ('人間的本質獲得のための共産主義\n（『経済学・哲学草稿』）', ''),
        ('プロレタリアートによる人間解放\n（『ヘーゲル法哲学批判序説』）', 'パリへ亡命'), ('現実の人間（市民）による人間の解放\n（『ユダヤ人問題によせて』）', ''),
        ('官僚によっては自由は実現できない\n（『ヘーゲル国法論批判』）', ''), ('s第二の心理的撃発', ''), ('言論による自由の実現\n（「ライン新聞」）', ''), ('s第一の心理的撃発', '')]
HB, HS, GAP = 66, 84, 34
f = U('heiwa_miti/zu_marx', W, sum((HS if t[0] == 's' else HB) + GAP for t, _ in ROWS) - GAP, TITLE, size=20, sw=1.8, head=10)


def burst(cx, cy, rx, ry, k=14):
    """ぎざぎざの形（心理的撃発）"""
    p = []
    for i in range(k * 2):
        a = math.pi * (i + .5) / k; r = 1 if i % 2 else .74
        p.append(f'{n(cx + rx * r * math.cos(a))},{n(cy + ry * r * math.sin(a))}')
    f.shape(f'polygon points="{" ".join(p)}"', 1)


y = 0
for i, (t, side) in enumerate(ROWS):
    s = t[0] == 's'; h = HS if s else HB
    if s: burst(CX, y + h / 2, 178, h / 2); f.T(CX, y + h / 2, t[1:], 20)
    else: f.box(0, y, W, h, t)
    y += h
    if i < len(ROWS) - 1:
        f.L(CX, y + GAP + (9 if ROWS[i + 1][0][0] == 's' else 0), CX, y + 2, a=1)
        if side: f.T(CX - 18, y + GAP / 2, side, 17, 'end')
        y += GAP
f.cap(TITLE, 19)

FIG = f'<figure class="book-fig"><img src="zu_marx.svg" alt="{TITLE}" width="{W}" height="{round(W * (f.h + 10) / (W + 10))}" loading="lazy"/></figure>'
CSS = '<link rel="stylesheet" href="../theme/pages/book-figs.css?v=202612201">'

if __name__ == '__main__':
    f.save()
    p = ROOT / 'heiwa_miti/chapter_4.html'; s = p.read_bytes().decode('utf-8')
    strip = lambda t: re.sub(r'<[^>]+>', '', t); old = strip(s)
    s = re.sub(r'<figure class="book-fig">.*?</figure>', '', s).replace('<span style="display:none">（図：省略）</span>', '（図：省略）')
    assert s.count('（図：省略）') == 1
    s = s.replace('（図：省略）', '<span style="display:none">（図：省略）</span>' + FIG)
    if 'book-figs.css' not in s: s = s.replace('</head>', CSS + '</head>', 1)
    assert strip(s) == old
    p.write_bytes(s.encode('utf-8'))
