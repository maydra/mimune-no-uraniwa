# -*- coding: utf-8 -*-
"""組んだものの検査: 番号の抜け・重なり、材料のこぼれ、長さの外れた組（work/outliers.txt）、画面のデータとの一致"""
import json, re, statistics as st
import build as B, fine as F, parse as P
sq = lambda t: re.sub(r'\s', '', t)
A, _ = P.load_all()
err = 0; O = []; R = {'j': [], 'e': []}
for k, S in A.items():
    rows = B.rows_of(k, S); G, U = B.fine_of(k)
    raw = {}
    for f in F.UN.glob('%02d%02d%02d-*.json' % k):
        us = json.loads(f.read_text(encoding='utf-8')); raw.update({u['u']: u for u in us})
        e = F.check(us, {'units': json.loads((F.FI / f.name).read_text(encoding='utf-8'))})
        if e: err += 1; print(f.stem, e[:3])
    for i, r in enumerate(rows):
        if r['k'] == 'sub': continue
        if i not in G: err += 1; print(k, i, '組が無い'); continue
        for L in P.LANGS:
            t = r.get(L, ''); t = '' if t == '〔원문 없음〕' else t
            if L == 'ja':          # ページは直したあと。直した文と、直しの字数の差だけ許す
                if sq(t) != sq(''.join(s[0] for s in U[i][L])): err += 1; print(k, i, L, 'こぼれ', [x for x in __import__('difflib').unified_diff([sq(s[0]) for s in U[i][L]], [], lineterm='', n=0)][:0], len(sq(t)), len(sq(''.join(s[0] for s in U[i][L]))))
            elif sq(t) != sq(''.join(s[0] for s in raw[i][L])): err += 1; print(k, i, L, 'こぼれ')
        for j, g in enumerate(G[i]):
            K = sum(len(sq(U[i]['ko'][n - 1][0])) for n in g.get('k', []))
            for f, L in (('j', 'ja'), ('e', 'en')):
                n = sum(len(sq(U[i][L][y - 1][0] if isinstance(y, int) else y['t'])) for y in g.get(f, []) if not isinstance(y, int) or y not in g.get(f + 'o', []))
                if K >= 25: R[f].append((n / K, k, i, j))
for f in 'je':
    m = st.median(x[0] for x in R[f]); lo, hi = (.6, 1.6) if f == 'j' else (.4, 2.3)
    bad = [x for x in R[f] if not lo <= x[0] / m <= hi]
    print(f, '組', len(R[f]), '中央値', round(m, 2), '外れ', len(bad))
    O += [(f, x[0] / m, *x[1:]) for x in bad]
W = []
for f, r, k, i, j in O:
    G, U = B.fine_of(k); g, u = G[i][j], U[i]
    tx = lambda ff, L: ' '.join(u[L][y - 1][0] if isinstance(y, int) else '{' + y['t'] + '}' for y in g.get(ff, []))
    W.append(f'[{f} {r:.2f}] {k} U{i} 組{j + 1}\n K {" ".join(u["ko"][n - 1][0] for n in g["k"])}\n {f.upper()} {tx(f, "ja" if f == "j" else "en")}')
(F.HERE / 'work/outliers.txt').write_text('\n'.join(W), encoding='utf-8')
print('誤り', err)
