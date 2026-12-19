# -*- coding: utf-8 -*-
"""訪韓修練会御言集のページの <img src="….gif"> を、描き直した SVG の <figure class="book-fig"> に替える。

- 「図−１」は <h2> だったので、上の帯（節の名前）と目次に並んでいた（2026-12-19、ユーザー
  「図がパンくずリストの目次にならないように注意してよ」）。図の下の <figcaption> にして、目次からも外す。
  id は残すので、前に作った #006 のようなリンクは今までどおり飛べる
- 本文の字は空白も含めて変えない（読む人のマーカーの位置は「本文の何文字目か」で覚えているため）

    python -X utf8 _tools/houkansyuu_figs/put.py    # 2回目からは何もしない
"""
import re
from html import unescape, escape

from draw import FIGS, ROOT

CSS = '<link rel="stylesheet" href="../theme/pages/book-figs.css?v=202612191">'
IMG = re.compile(
    r'<img\b[^>]*?src="(?P<s>\w+)\.gif"[^>]*/>'
    r'(?:(?P<nl>\n)(?:<h2 class="bh bh0" id="(?P<id>\d+)"><a href="#\d+">(?P<h>[^<]*図[^<]*)</a></h2>(?:\n<br/>)?|<b>(?P<b>図[^<]*)</b>))?')


def text(t):
    t = re.sub(r'<div class="toc" id="toc">.*?</div>', '', t, flags=re.S)
    return unescape(re.sub(r'<[^>]+>', '', t))


def main():
    figs = {f.out: f for f in FIGS}
    used = set()
    for book in ('houkansyuu_jyosei', 'houkansyuu_dansei'):
        for page in sorted((ROOT / book).glob('0*.html')):
            raw = page.read_bytes().decode('utf-8')
            src = raw.replace('\r\n', '\n')

            def sub(m):
                key = f'{book}/{m["s"]}'
                f = figs[key]; used.add(key)
                w, h = f.w + 2 * f.pad, f.h + 2 * f.pad
                show = round(min(w * 1.35, 460))
                img = (f'<figure class="book-fig"><img src="{m["s"]}.svg" alt="{escape(f.title)}" '
                       f'width="{show}" height="{round(show * h / w)}" loading="lazy"/>')
                cap = m['h'] or m['b']
                if cap:
                    i = f' id="{m["id"]}"' if m['id'] else ''
                    img += f'\n<figcaption{i}>{cap}</figcaption>'
                tail = '\n' if m['h'] and m.group(0).endswith('<br/>') else ''
                return img + '</figure>' + tail
            out = IMG.sub(sub, src)
            if out == src:
                continue
            out = re.sub(r'<li class="toc-b lv0"><a href="#\d+">[^<]*図[-−―ー－][^<]*</a></li>', '', out)
            out = out.replace('</head>', CSS + '\n</head>', 1)
            a, b = text(src), text(out)
            assert a.split('</head>')[-1].strip() and a.replace('\n', '') == b.replace('\n', ''), page
            print(page.relative_to(ROOT), out.count('class="book-fig"'), '枚', '字数', len(a), '→', len(b))
            page.write_bytes((out.replace('\n', '\r\n') if '\r\n' in raw else out).encode('utf-8'))
    print('使った図', len(used), '/', len(figs), sorted(set(figs) - used))


if __name__ == '__main__':
    main()
