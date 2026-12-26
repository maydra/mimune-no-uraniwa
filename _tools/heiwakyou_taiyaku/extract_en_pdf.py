# -*- coding: utf-8 -*-
"""『平和経』の公式の英語版（掲示板 VUEp「2. Pyeong Hwa Gyeong」の篇の扉に付いた PDF 10本）を講演ごとに分けて src/VUEp-pdf-en.jsonl に書く。

    pdftotext -enc UTF-8 -layout N.pdf N.txt を work/VUEp-pdf/ に作ってから
    python -I -X utf8 _tools/heiwakyou_taiyaku/extract_en_pdf.py

記事のほうは使わない。0911・0913・0914 は別の講演（1011・1013・1014）が貼られ、0918・0919 は無く、「’」が「E」に化けた所もあるため。
1行1講演: {"key", "title", "head": [日付・場所・行事の行], "lines": [段落]}
"""
import difflib
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
P = HERE / 'work' / 'VUEp-pdf'
MON = 'January|February|March|April|May|June|July|August|September|October|November|December'


def sq(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


def curly(s):
    s = re.sub(r'\s*--\s*', '—', s)
    s = re.sub(r'(^|[\s(\[—“‘])"', r'\1“', s).replace('"', '”')
    s = re.sub(r"(^|[\s(\[—“])'(?=\w)", r'\1‘', s).replace("'", '’')
    return s


def blocks(lines):
    out, buf = [], []
    for l in lines + ['']:
        if l.strip():
            buf.append(l.strip())
        elif buf:
            out.append(buf); buf = []
    return out


def main():
    rows = []
    for b in range(1, 11):
        L = (P / f'{b}.txt').read_text(encoding='utf-8').replace('\f', '\n').split('\n')
        heads = [i for i, l in enumerate(L) if re.match(rf'\s*Book {b}\b', l)]
        toc = {}
        for bl in blocks(L[heads[0] + 1:heads[1]]):
            buf = ''
            for l in bl:                        # 目次の項目が空行なしで続く篇もある
                buf = (buf + ' ' + l).strip()
                m = re.fullmatch(r'(\d+)\.\s+(.*?)\s+(\d{1,4})(\s*\([^)]*\)?)?', buf)
                if m:
                    toc[int(m[1])] = m[2]
                    buf = ''
        assert sorted(toc) == list(range(1, len(toc) + 1)), (b, sorted(toc))
        at, i = {}, heads[1] + 1
        for n in sorted(toc):
            want = sq(f'{n}{toc[n]}')
            cand = []
            for j in range(i, len(L)):
                if re.match(rf'\s*{n}\.\s', L[j]):
                    t, k = '', j
                    while k < len(L) and len(t) < len(want):
                        t += sq(L[k]); k += 1
                    if t == want:
                        at[n] = (j, k); i = k; break
                    t = ''
                    for q in range(j, min(j + 3, len(L))):               # 目次と本文で題が少し違う講演
                        t += sq(L[q])
                        r = difflib.SequenceMatcher(None, t, want).ratio()
                        if r > 0.8:
                            cand.append((r, j, q + 1))
            if n not in at and cand:
                r, j, k = max(cand); at[n] = (j, k); i = k
                print('題が少し違う', b, n, toc[n], '/', ' '.join(x.strip() for x in L[j:k]))
            assert n in at, (b, n, toc[n])
        for n in sorted(toc):
            e = at[n + 1][0] if n + 1 in at else len(L)
            bl = blocks(L[at[n][1]:e])
            head = []
            if bl and any(re.search(rf'\b({MON})\b.*\d{{4}}', x) for x in bl[0][:2]) and max(map(len, bl[0])) < 110:
                head = [curly(x) for x in bl[0]]       # 日付・場所・行事の行は1行ずつ
                bl = bl[1:]
            paras = []
            for x in (curly(' '.join(x)) for x in bl):
                # 頁の変わり目で割れた段落をつなぐ
                if paras and (x[0].islower() or re.search(r'\b(to|of|the|and|for|in|from|by|a|with|that)$', paras[-1]) or (len(paras[-1]) > 110 and not re.search(r'[.?!:;”’)\]…]$', paras[-1]))):
                    paras[-1] += ' ' + x
                else:
                    paras.append(x)
            rows.append({'key': f'{b:02d}{n:02d}', 'title': curly(toc[n]), 'head': head, 'lines': paras})
    (HERE / 'src' / 'VUEp-pdf-en.jsonl').write_text(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows), encoding='utf-8', newline='\n')
    print(len(rows), '講演', sum(len(x) for r in rows for x in r['lines']), '字')


main()
