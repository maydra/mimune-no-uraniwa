# -*- coding: utf-8 -*-
"""work/typo.json の日本語の直しを、裏庭の日本語のページ（makotonofubokyou/HHCC.html）に当てる。
    python -X utf8 apply_ja.py [--write]     # 付けなければ数えるだけ
文の頭か尻と直す語句を合わせて、ページにちょうど1か所のときだけ直す。ルビ・タグで切れていて見つからない所は一覧に出す"""
import html, json, sys
import fine as F, parse as P
T = json.loads((F.HERE / 'work/typo.json').read_text(encoding='utf-8'))
pages, ok, ng, done = {}, 0, [], []
for name, us in T.items():
    p = P.SITE / f'{name[:4]}.html'
    if p not in pages:
        pages[p] = p.read_bytes().decode('utf-8')
    U = {u['u']: u for u in json.loads((F.UN / f'{name}.json').read_text(encoding='utf-8'))}
    for u, d in us.items():
        for n, fx in d.get('ja', {}).items():
            s = U[int(u)]['ja'][int(n) - 1][0]
            for o, w in fx:
                if o not in s:
                    ng.append((name, u, n, o, w, '前の直しと重なり')); continue
                i = s.index(o); t = pages[p]; hit = None
                for a in (0, 6, 12, 20, 30, 60, 400):          # 前後に文の字を足して1か所にしぼる
                    x, y = max(0, i - a), min(len(s), i + len(o) + a)
                    q = html.escape(s[x:y], quote=False)
                    c = t.count(q)
                    if c == 1:
                        hit = (q, html.escape(s[x:i] + w + s[i + len(o):y], quote=False)); break
                    if c == 0:
                        break
                if hit:
                    pages[p] = t.replace(*hit); ok += 1; done.append(f'{name} {o} → {w}')
                    s = s[:i] + w + s[i + len(o):]
                else:
                    ng.append((name, u, n, o, w, '見つからない・複数'))
print('直せる', ok, '直せない', len(ng))
for x in ng:
    print(*x)
(F.HERE / 'work/ja-typo-done.txt').write_text('\n'.join(done), encoding='utf-8')
if '--write' in sys.argv:
    for p, t in pages.items():
        p.write_bytes(t.encode('utf-8'))
