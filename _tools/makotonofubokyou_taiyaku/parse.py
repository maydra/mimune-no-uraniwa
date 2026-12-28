# -*- coding: utf-8 -*-
"""3か国語の本文を、小見出し（sub）・前書き（intro）・番号のみ言（num）の並びに分け、番号を目印に行へ組む。
韓国語が正。台本から import して使う（load_all() → {節: {'ko':[...], 'ja':[...], 'en':[...]}}, 題）。
    python -I -X utf8 parse.py      # 組めない所・長さの外れの一覧
"""
import html, json, pathlib, re, statistics
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SITE = ROOT / 'makotonofubokyou'
LANGS = ('ko', 'ja', 'en')
RE_NUM = re.compile(r'^(\d{1,3})(?:\s*[.．]\s+|\s+|(?=[^\d\s.,)년월일차대%\-]))(.*)$', re.S)
RE_SEC = {'ko': re.compile(r'^제?\s*(\d+)\s*절\s*(.*)$'), 'en': re.compile(r'^Section\s*(\d+)\s*[.:]?\s*(.*)$', re.I)}
SUBMAX = {'ko': 45, 'en': 95}
END = re.compile(r'[.?!:;,…”"’\'」』]\s*$')
# src の乱れの直し: (言語, 節): [(元, 後)]。どれもちょうど1か所
FIX = json.loads((HERE / 'fix.json').read_text(encoding='utf-8')) if (HERE / 'fix.json').exists() else {}

def split(L, lines):
    out, last = [], 0
    for l in lines:
        if L == 'ko' and re.match(r'^[제재]\s*\d+\s*[편장절]\s', l) and len(l) < 60:
            continue
        if out and out[-1]['k'] == 'sub' and re.match(r'^\(\d{4}', l) and len(l) < 60:
            out[-1]['t'] += ' ' + l
            continue
        if re.fullmatch(r'<[^>]{20,120}>', l):      # 長い標語の小見出し（fix.json で印を付けたもの）
            out.append({'k': 'sub', 't': l[1:-1]})
            continue
        if l == '<상파울루 선언문>' and out[-1]['k'] == 'intro':      # 日本語・英語では前書きの続き
            out[-1]['t'] += '\n' + l
            continue
        m = RE_NUM.match(l)
        if m and int(m[1]) == last + 1:
            last += 1
            out.append({'k': 'num', 'n': last, 't': m[2].strip()})
        # 英語の番号は末尾に出典（巻-頁, 年/月/日）が付くので、そのあとの文末でない行は次の小見出し（標語は長い）
        elif L == 'en' and out and out[-1]['k'] == 'num' and re.search(r'\([^()]*\d{4}[/.]\d\d?[/.]\d\d?\)$', out[-1]['t']) and len(l) < 260 and not re.search(r'[.?!]$', l):
            out.append({'k': 'sub', 't': l})
        elif re.match(r'^\d+\)\s*\S', l) and len(l) < SUBMAX[L] or (len(l) < SUBMAX[L] and not END.search(l) and not re.search(r'\(\d{3}-\d{3}', l) and not re.fullmatch(r'[\d\W]+', l)):
            out.append({'k': 'sub', 't': l})
        elif out and out[-1]['k'] in ('num', 'intro'):
            out[-1]['t'] += '\n' + l
        else:
            out.append({'k': 'intro', 't': l})
    return out

def load_src(L):
    secs = {}
    for l in (HERE / 'src' / f'{L}.jsonl').read_text(encoding='utf-8').splitlines():
        r = json.loads(l)
        k = tuple(r['key'])
        t = r['text']
        for a, b in FIX.get(f'{L}-{"-".join(map(str, k))}', []):
            assert t.count(a) == 1, (L, k, a, t.count(a))
            t = t.replace(a, b)
        if L == 'en':
            t = re.sub(r'\bllhwa', 'Ilhwa', t).replace('|', '')
        t = re.sub('[\ue000-\uf8ff]', '', t)
        lines = t.split('\n')
        heads = [i for i, x in enumerate(lines) if RE_SEC[L].match(x) and len(x) < 260]
        parts = [(i, heads[j + 1] if j + 1 < len(heads) else len(lines)) for j, i in enumerate(heads)] or [(-1, len(lines))]
        for a, b in parts:
            m = RE_SEC[L].match(lines[a]) if a >= 0 else None
            kk = k[:2] + (int(m[1]),) if m and len(parts) > 1 else k
            if kk in secs:
                print('重なり', L, kk, r['post'])
                continue
            secs[kk] = {'post': r['post'], 'title': m[2].strip() if m else re.sub(r'^.*?\d+\s*-\s*\d+\s*-\s*\d+절?\.?\s*', '', r['title']).strip(' .'), 'items': split(L, lines[a + 1:b]),
                        'head': lines[:a] if a > 0 else []}
    return secs

def load_ja():
    secs = {}
    for f in sorted(SITE.glob('[01][0-9][0-9][0-9].html')):
        h, c, cur = int(f.stem[:2]), int(f.stem[2:]), None
        for l in f.read_text(encoding='utf-8').split('\n'):
            m = re.match(r'<h3 class="lv1" id="(\w+)"[^>]*>(.*?)</h3>', l)
            if m:
                cur = None
                if m[1].isdigit():
                    t = html.unescape(re.sub(r'<[^>]+>', '', m[2]))
                    cur = secs[(h, c, int(m[1]))] = {'title': re.sub(r'^第.+?節\s*', '', t).strip(), 'items': []}
                continue
            if l.startswith('</div>') and cur and cur['items']:
                cur = None
            m = re.match(r'<p(?: class="(\w+)")?>(.*)</p>', l)
            if not (m and cur):
                continue
            it, n = cur['items'], re.match(r'<b class="pno">(\d+)</b>\s*', m[2])
            t = html.unescape(re.sub(r'<[^>]+>', '', m[2][n.end():] if n else m[2])).strip()
            if (h, c) == (5, 4) and t == '三億六千万双の祝福完成とサタン世界の血統断切':   # 2行に割れた標語
                it[-1]['t'] += t
                continue
            if n:
                it.append({'k': 'num', 'n': int(n[1]), 't': t})
            elif (h, c) == (10, 3) and re.search(r'宣言」の要旨$', t) and it[-1]['k'] == 'intro':   # 韓国語・英語では前書きの続き
                it[-1]['t'] += '\n' + t
            elif re.match(r'第\d+節', t):          # 元の記事に残った節の行
                continue
            elif it and t.startswith('＊'):        # 語の注
                it[-1]['t'] += '\n' + t
            elif it and it[-1]['k'] == 'sub' and re.match(r'[（(][一二]', t) and len(t) < 60:
                it[-1]['t'] += t
            # サイトで小見出しの印が付いていない短い行も、小見出しとみる（前書き・み言の段落に紛れているもの）
            elif m[1] == 'subhead' or (len(t) < 45 and not re.search(r'[。？！、」』）)]$', t)):
                it.append({'k': 'sub', 't': t})
            elif it and it[-1]['k'] == 'num' and re.match(r'自分の家庭の名前で報告祈祷する時代宣布', t):   # 印の無い小見出し（12-3-2 の27）
                it.append({'k': 'sub', 't': t})
            elif it and it[-1]['k'] == 'num' and m[1] != 'intro':
                it[-1]['t'] += '\n' + t
            elif it and it[-1]['k'] == 'intro':
                it[-1]['t'] += '\n' + t
            else:
                it.append({'k': 'intro', 't': t})
    return secs

def gaps(items):
    """番号ごとに、その番号の前にある小見出し・前書きと、番号の本文に分ける"""
    g, cur, num = {}, [], {}   # num の値は {'t': 本文}（promote が末尾を小見出しに切り出せるように）
    for x in items:
        if x['k'] == 'num':
            g[x['n']] = cur; num[x['n']] = {'t': x['t']}; cur = []
        else:
            cur.append(x)
    g[None] = cur
    return g, num

WEAK = {'ko': 45, 'ja': 45, 'en': 95}

def promote(L, prev, blk, want):
    """ほかの言語に小見出しがあるのに、この言語に足りないとき、前書きや前の番号の末尾に紛れた短い行を小見出しにする"""
    def weak(l):
        return len(l) < WEAK[L] and not re.search(r'[.。？?！!]$', l)
    while sum(x['k'] == 'sub' for x in blk) < want:
        hit = None
        for i, x in enumerate(blk):
            if x['k'] == 'intro':
                ls = x['t'].split('\n')
                j = next((j for j, l in enumerate(ls) if weak(l) and j + 1 < len(ls)), None)
                if j is not None:
                    hit = [{'k': 'intro', 't': '\n'.join(ls[:j])}] * (j > 0) + [{'k': 'sub', 't': ls[j]}, {'k': 'intro', 't': '\n'.join(ls[j + 1:])}]
                    blk[i:i + 1] = hit
                    break
        if hit is None and prev is not None and not blk:
            ls = prev['t'].split('\n')
            j = next((j for j in range(len(ls) - 1, 0, -1) if weak(ls[j])), None)
            if j is not None:
                prev['t'] = '\n'.join(ls[:j])
                hit = [{'k': 'sub', 't': ls[j]}] + [{'k': 'intro', 't': '\n'.join(ls[j + 1:])}] * (j + 1 < len(ls))
                blk[:] = hit
        if hit is None:
            return

def rows(sec):
    """1節の行 [{k, n?, ko, ja, en}] と、組めなかった所"""
    S = {L: gaps(sec[L]['items']) for L in LANGS if L in sec}
    out, bad = [], []
    for n in list(range(1, max(len(s[1]) for s in S.values()) + 1)) + [None]:
        gs = {L: S[L][0].get(n, []) for L in S}
        cnt = lambda: {L: sum(x['k'] == 'sub' for x in gs[L]) for L in S}  # noqa: E731
        subs = cnt()
        if len(set(subs.values())) > 1:
            for L in S:
                nums = S[L][1]
                prev = nums.get(n - 1) if n else nums.get(max(nums, default=0))
                promote(L, prev, gs[L], sorted(subs.values())[len(subs) // 2] or max(subs.values()))
            subs = cnt()
        if len(set(subs.values())) > 1:
            bad.append((n, {L: [(x['k'], x['t'][:60]) for x in gs[L]] for L in S}))
        # 小見出しの無い言語の前書きは、ほかの言語の1つ目の小見出しの下の前書きと組む
        lead = any(gs[L] and gs[L][0]['k'] == 'intro' for L in S if subs[L])
        base = {L: 1 if not subs[L] and max(subs.values()) and not lead else 0 for L in S}
        for i in range(max(subs.values()) + 1):
            cells = {'sub': {}, 'intro': {}}
            for L in S:
                j = base[L]
                for x in gs[L]:
                    if x['k'] == 'sub':
                        j += 1
                    if j == i:
                        cells[x['k']][L] = '\n'.join(filter(None, [cells[x['k']].get(L), x['t']]))
            for k in ('sub', 'intro'):
                if cells[k]:
                    out.append({'k': k, **cells[k]})
                    if len(cells[k]) < len(S) and k == 'intro':
                        bad.append((n, '前書きの無い言語', {L: cells[k].get(L, '')[:50] for L in S}))
        if n:
            out.append({'k': 'num', 'n': n, **{L: S[L][1][n] for L in S if n in S[L][1]}})
            if any(n not in S[L][1] for L in S):
                bad.append((n, '番号の無い言語', [L for L in S if n not in S[L][1]]))
    for r in out:
        for L in LANGS:
            if isinstance(r.get(L), dict):
                r[L] = r[L]['t']
    return out, bad

def load_all():
    ko, ja, en = load_src('ko'), load_ja(), load_src('en')
    return {k: {L: d[k] for L, d in (('ko', ko), ('ja', ja), ('en', en)) if k in d} for k in sorted(ko)}, (set(ja) | set(en)) - set(ko)

def outliers(all_rows, lo=.7, hi=1.4, minlen=80):
    res = []
    for L in ('ja', 'en'):
        q = [(k, r, len(r[L]) / len(r['ko'])) for k, rs in all_rows.items() for r in rs if r['k'] == 'num' and r.get('ko') and r.get(L)]
        md = statistics.median(x[2] for x in q)
        res += [(L, k, r['n'], round(v / md, 2)) for k, r, v in q if len(r['ko']) >= minlen and not lo <= v / md <= hi]
    return res

if __name__ == '__main__':
    A, extra = load_all()
    print('節', len(A), '韓国語に無い節', extra, '欠け', [(k, [L for L in LANGS if L not in v]) for k, v in A.items() if len(v) < 3])
    AR, nb = {}, 0
    for k, s in A.items():
        AR[k], bad = rows(s)
        for b in bad:
            nb += 1; print(k, *b)
    o = outliers(AR)
    print('行', sum(map(len, AR.values())), 'み言', sum(r['k'] == 'num' for v in AR.values() for r in v), '組めない所', nb, '長さの外れ', {L: sum(x[0] == L for x in o) for L in ('ja', 'en')})
