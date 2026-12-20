# -*- coding: utf-8 -*-
"""統一思想要綱のページの図（img/ の韓国語のスキャン）を、描き直した SVG（fig/）に替える。本文の字は変えない。

    python -X utf8 _tools/touitusisou_figs/put.py    # 何度回してもよい（大きさと説明を書き直すだけ）
"""
import re
from html import escape, unescape

from draw import FIGS, ROOT

V = '202612201'
CSS = f'<link rel="stylesheet" href="../theme/pages/book-figs.css?v={V}">'
FIG = re.compile(r'<figure class="(?:fig|book-fig)"><img\b[^>]*?src="(?:img|fig)/(fig[\d-]+)\.\w+"[^>]*/></figure>')
# 元のページに図の場所が無かったもの。この文の段落のすぐ後ろに入れる（改行も足さない＝本文の文字の位置を変えない）
NEW = {'fig09-3': '図９―３のようになる。</p>', 'fig11-9': '図11―９のようになる。</p>', 'fig12-1': '図12―１のようになる。</p>', 'fig12-2': '図12―２のようになる。</p>'}
text = lambda t: unescape(re.sub(r'<[^>]+>', '', t))


def main():
    figs = {f.out.split('/')[-1]: f for f in FIGS}
    used = []
    for page in sorted((ROOT / 'touitusisou').glob('[01]*.html')):
        raw = page.read_bytes().decode('utf-8')

        def sub(m):
            f = figs[m[1]]; used.append(m[1])
            w, h = f.w + 2 * f.pad, f.h + 2 * f.pad
            show = round(min(w * 1.25, 600))
            return f'<figure class="book-fig"><img src="fig/{m[1]}.svg" alt="{escape(f.title)}" width="{show}" height="{round(show * h / w)}" loading="lazy"/></figure>'
        src = raw
        for k, a in NEW.items():
            if a in src and f'fig/{k}.svg' not in src:
                assert src.count(a) == 1, (page, k)
                src = src.replace(a, a + f'<figure class="book-fig"><img src="fig/{k}.svg"/></figure>')
        out = FIG.sub(sub, src)
        if out == raw:
            continue
        if 'book-figs.css' not in out:
            out = out.replace('</head>', CSS + '</head>', 1)
        assert text(raw) == text(out), page
        page.write_bytes(out.encode('utf-8'))
    print('入れた図', len(used), '/', len(figs), sorted(set(figs) - set(used)))


if __name__ == '__main__':
    main()
