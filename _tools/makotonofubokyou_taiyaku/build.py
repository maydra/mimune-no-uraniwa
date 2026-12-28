# -*- coding: utf-8 -*-
"""天一国経典『真の父母経』の韓日英対訳を taiyaku/makotonofubokyou/ に書き出す（番号のみ言ごとに1行）。

材料は extract.py（src/ko.jsonl・en.jsonl）とサイトの makotonofubokyou/*.html、行への組み方は parse.py。
ビューアは _tools/heiwakyou_taiyaku/build.py の patch_viewer を通した平和経の画面を、さらにこの本向けに書き換える。
注（※）は NOTES に手で書く。
    python -X utf8 _tools/makotonofubokyou_taiyaku/build.py
"""
import datetime, importlib.util, json, pathlib, re, sys
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import parse as P  # noqa: E402
OUT = ROOT / 'taiyaku' / 'makotonofubokyou'
KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三']
CAFE = 'https://m.cafe.daum.net/ckatkfkdrhdqn/W2OB/'
NAME = {'ja': '真の父母経', 'ko': '참부모경', 'en': 'Chambumo Gyeong'}
# {節: {番号: {言語: 注}}}。版の違い・材料の欠け
KO_LACK = '※ 이 번호의 뒷부분은 자료로 쓴 게시판 글에 빠져 있어, 일본어판에서 옮긴 비공식 번역(AI 번역)으로 채웠습니다.'
NOTES = {
    (3, 3, 1): {19: {'ko': KO_LACK}},
    (12, 3, 2): {37: {'ko': KO_LACK}},
    (11, 3, 1): {25: {'ko': '※ 이 번호의 말씀은 자료로 쓴 게시판 글에 빠져 있어, 일본어판에서 옮긴 비공식 번역(AI 번역)으로 채웠습니다. 출처는 말씀선집 90-266입니다.'}},
    (12, 3, 1): {3: {'ja': '※韓国語は「旧約時代にみ旨を完成できなかったことによって、そのみ旨が成約時代に移ってきた」で、新約時代の一文はありません。'}},
}


def heads():
    """篇・章の題。日本語はサイトの各ページ、韓国語は記事の頭の行（多数決）、英語は PDF の目次"""
    from collections import Counter
    import html
    hen, sho = {}, {}
    for f in (ROOT / 'makotonofubokyou').glob('[01][0-9][0-9][0-9].html'):
        t = f.read_text(encoding='utf-8')
        h, c = int(f.stem[:2]), int(f.stem[2:])
        sho[(h, c)] = {'ja': {html.unescape(re.search(r'<span class="label">.*?</span><h2>(.*?)</h2>', t)[1]): 1}}
        m = re.search(r'<h3 class="lv1" id="hen\d+"><a[^>]*>第\S+?篇[\s　]*(.*?)</a>', t)
        if m:
            hen[h] = {'ja': {html.unescape(m[1]): 1}}
    for l in (HERE / 'src/ko.jsonl').read_text(encoding='utf-8').splitlines():
        r = json.loads(l)
        h, c, _ = r['key']
        for x in r['text'].split('\n')[:5]:
            m = re.match(r'^제\s*(\d+)\s*([편장])\s*[-–.]?\s*(.+)$', x)
            if m and len(x) < 70 and int(m[1]) == (h if m[2] == '편' else c):
                d = hen.setdefault(h, {}) if m[2] == '편' else sho.setdefault((h, c), {})
                d.setdefault('ko', Counter())[m[3].strip()] += 1
    for h in range(1, 14):
        t = (HERE.parents[2] / f'cafe-survey/boards/VUG2-pdf/{h}.txt').read_text(encoding='utf-8')
        hen[h]['en'] = {re.match(r'.*?Book \d+[.:]\s*-?\s*(.+)', t.split('\n')[0])[1].strip(): 1}
        for m in re.finditer(r'(?m)^Chapter (\d+)\. (.+)$', t):
            x = re.sub(r'\s+\d+(\s+Section .*)?$', '', m[2]).strip()
            sho.setdefault((h, int(m[1])), {})['en'] = {x: 1}
    pick = lambda d: {L: max(v, key=v.get) for L, v in d.items()}  # noqa: E731
    return {k: pick(v) for k, v in hen.items()}, {k: pick(v) for k, v in sho.items()}


def preface(h, S):
    """篇の前書き（各篇の第1章第1節の前）。3か国語とも段落の数が違うので、数が合えば段落ごと、合わなければ1つの行に"""
    import html
    ko = [x for x in S['ko']['head'] if len(x) > 70]
    t = (ROOT / f'makotonofubokyou/{h:02d}01.html').read_text(encoding='utf-8')
    t = t[t.index(f'id="hen{h}"'):t.index('<h3 class="lv1" id="1"')]
    ja = [html.unescape(re.sub(r'<[^>]+>', '', x)).strip() for x in re.findall(r'<p[^>]*>(.*?)</p>', t)]
    en = json.loads((HERE / 'src/en_preface.json').read_text(encoding='utf-8'))[str(h)]
    d = {'ko': ko, 'ja': ja, 'en': en}
    if len({len(v) for v in d.values()}) == 1:
        return [{'k': 'intro', **{L: d[L][i] for L in d}} for i in range(len(ko))]
    return [{'k': 'intro', **{L: '\n'.join(v) for L, v in d.items()}}]


def rows_of(k, S):
    rows, _bad = P.rows(S)
    return (preface(k[0], S) if k[1] == k[2] == 1 else []) + rows


# 片方の言語に無い小見出しの非公式訳 {(節, 行): {言語: 訳}}
SUBFILL = {((13, 1, 5), 0): {'ko': '천력 선포와 참부모님 금혼식'}}
ONLY = {'ja': ('日本語版のみ', '点線の文は日本語版のみ（原文に無い）', '※ 일본어판에만 있는 문장 (일본어에서 비공식 번역): '),
        'en': ('English edition only', 'Dotted: English edition only (not in the Korean)', '※ 영어판에만 있는 문장 (영어에서 비공식 번역): ')}
AISEG = {'ja': '色付きの所は非公式訳（AI翻訳）', 'en': 'Shaded: unofficial (AI translation)'}


_ty = HERE / 'work/typo.json'
TYPO = json.loads(_ty.read_text(encoding='utf-8')) if _ty.exists() else {}


def fine_of(k):
    """{行: 組の並び}（work/fine/）と {行: 文}（work/units/）"""
    g, u = {}, {}
    for f in sorted((HERE / 'work/fine').glob('%02d%02d%02d-*.json' % k)):
        g.update({x['u']: x['g'] for x in json.loads(f.read_text(encoding='utf-8'))})
        u.update({x['u']: x for x in json.loads((HERE / 'work/units' / f.name).read_text(encoding='utf-8'))})
        for un, d in TYPO.get(f.stem, {}).items():      # 字の直し（typo.py）
            for L, e in d.items():
                for n, fx in e.items():
                    s = u[int(un)][L][int(n) - 1]
                    for o, w in fx:
                        if o in s[0]:
                            s[0] = s[0].replace(o, w, 1)
    for x in u.values():                                # 出典の番号のハイフン抜け（028063, 1970/… → 028-063）
        for s in x['en']:
            s[0] = re.sub(r'(?<!\d)(\d{3})(\d{3}), ?(?=(?:19|20)\d\d/)', r'\1-\2, ', s[0])
    return g, u


def tr_cell(L, items, only, sents, seen):
    """訳の欄1つ。公式の文・非公式訳（色付き）・その版だけの文（点線）をつなぐ。段落の頭では改行"""
    seg, mv = [], False
    for x in items:
        if isinstance(x, int):
            t, para = sents[x - 1]
            mv, seen[L] = mv or x < seen[L], max(seen[L], x)
            kind = 'jo' if x in only else ''
        else:
            t, para, kind = x['t'].strip(), False, 'ai'
        if seg:
            t = ('\n' if para and re.search(r'[。？！」』）)…：.?!"\'”’]$', seg[-1]['t']) else '' if L == 'ja' else ' ') + t      # 文の途中で割れた段落はつなぐ
        if seg and seg[-1]['k'] == kind:
            seg[-1]['t'] += t
        else:
            seg.append({'t': t, 'k': kind})
    c = {'t': ''.join(s['t'] for s in seg)}
    kinds = {s['k'] for s in seg}
    if kinds == {'ai'}:
        c['ai'] = 1
    elif kinds - {''}:
        c['seg'] = [{'t': s['t'], **({s['k']: 1} if s['k'] else {})} for s in seg]
        if 'jo' in kinds:
            c['jol'], c['jot'] = ONLY[L][:2]
        if 'ai' in kinds:
            c['ait'] = AISEG[L]
    if mv:
        c['mv'] = 1
    return c


def cells_of(k, rows):
    G, U = fine_of(k)
    cells, r = {L: [] for L in P.LANGS}, 0
    def put(d):
        nonlocal r
        for L in P.LANGS:
            cells[L].append({'r': r, 'span': 1, 't': '', **d.get(L, {})})
        r += 1
    for i, row in enumerate(rows):
        num = f'{row["n"]}. ' if row['k'] == 'num' else ''
        note = NOTES.get(k, {}).get(row.get('n'), {})
        if row['k'] == 'sub' or i not in G:
            d = {}
            for L in P.LANGS:
                t = row.get(L, '')
                t = '' if t == '〔원문 없음〕' else t
                d[L] = {'t': num + t if t else num.strip()}
                if row['k'] == 'sub':
                    fill = SUBFILL.get((k, i), {}).get(L)
                    d[L] = {'t': t or fill or '', **({'k': 1, 'h': 1} if t or fill else {}), **({'ai': 1} if not t and fill else {})}
                if L in note:
                    d[L]['notes'] = [note[L]]
            put(d)
            continue
        u, seen, gs = U[i], {'ja': 0, 'en': 0}, G[i]
        for j, g in enumerate(gs):
            ko = ' '.join(u['ko'][n - 1][0] for n in g.get('k', []))
            d = {'ko': {'t': ko} if ko else {'t': g.get('kt', ''), 'ai': 1}}
            for f, L in (('j', 'ja'), ('e', 'en')):
                if not g.get(f):
                    continue
                only = g.get(f + 'o', []) if ko else [x for x in g[f] if isinstance(x, int)] if not note.get('ko') else []
                d[L] = tr_cell(L, g[f], only, u[L], seen)
                if g.get(f + 'd'):
                    d[L]['notes'] = ['※ ' + x.lstrip('※ ') for x in g[f + 'd']]
                if g.get(f + 'ok') and ko:
                    d['ko'].setdefault('notes', []).append(ONLY[L][2] + g[f + 'ok'])
            if num and j == 0:                       # み言の番号は、最初の行の頭に
                for L in P.LANGS:
                    if L in d:
                        if d[L].get('seg'):
                            d[L]['seg'][0]['t'] = num + d[L]['seg'][0]['t']
                        d[L]['t'] = num + d[L]['t']
            if j == len(gs) - 1:
                for L, n in note.items():
                    d.setdefault(L, {}).setdefault('notes', []).append(n)
            put(d)
    return cells, r


def viewer():
    spec = importlib.util.spec_from_file_location('hk', ROOT / '_tools/heiwakyou_taiyaku/build.py')
    hk = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hk)
    s = hk.patch_viewer(hk.VIEWER.read_text(encoding='utf-8'), True)
    foot = [
        (r'foot: \(links\) => `出典（\$\{links\}）.*?`,\n', 'foot: (links) => `出典（${links}）: 韓国語は Daum カフェ「천일국 경전방」の掲示板「3. 참부모경」、日本語はみ旨の裏庭の『真の父母経』、英語は同じカフェの「3. Chambumo Gyeong」に付いた公式の英語版 PDF。`\n        + `み言の番号ごとに、文の単位で組んでいます。日本語版・英語版に無い所は、韓国語からの非公式訳（AI翻訳）で補いました（「非公式訳」ボタンで消せます）。英語版は意訳が多い訳です。`\n        + `材料に欠けがある所と、版で違う所の一部には「※」の注を付けました。`,\n'),
        (r'foot: \(links\) => `출처 \(\$\{links\}\).*?`,\n', 'foot: (links) => `출처 (${links}): 한국어는 다음 카페 「천일국 경전방」의 게시판 「3. 참부모경」, 일본어는 이 사이트의 『真の父母経』, 영어는 같은 카페의 「3. Chambumo Gyeong」에 첨부된 공식 영어판 PDF. `\n        + `말씀 번호별로, 문장 단위로 짝지었습니다. 일본어판·영어판에 없는 부분은 한국어에서 옮긴 비공식 번역(AI 번역)으로 채웠습니다(「비공식 번역」 버튼으로 숨길 수 있습니다). 영어판은 의역이 많습니다. `\n        + `자료에 빠진 곳과 판본이 다른 곳의 일부에는 「※」 주를 달았습니다.`,\n'),
        (r'foot: \(links\) => `Sources \(\$\{links\}\).*?`,\n', 'foot: (links) => `Sources (${links}): the Korean is from the board "3. 참부모경" in the Daum cafe "천일국 경전방"; the Japanese is the 真の父母経 on this site; the English is the official edition (PDF) attached to the board "3. Chambumo Gyeong" in the same cafe. `\n        + `Within each numbered passage the text is paired sentence by sentence. Passages missing from the Japanese or English edition are filled with unofficial (AI) translations from the Korean, which the Unofficial button hides. The English edition often paraphrases. `\n        + `Notes marked ※ point out some gaps in the source text and differences between editions.`,\n'),
    ]
    for a, b in foot:
        s, n = re.subn(a, lambda m: b, s, count=1, flags=re.S)
        assert n == 1, a
    for a, b in [('Pyeong Hwa Gyeong', NAME['en']), ('平和経', NAME['ja']), ('평화경', NAME['ko']),
                 ('taiyaku/heiwakyou/', 'taiyaku/makotonofubokyou/'), ("heiwakyou.", 'makotonofubokyou.')]:
        assert a in s, a
        s = s.replace(a, b)
    # 1行目が小見出しの節では、目次の先頭もその小見出しに（元のビューアは節の題で置き換える）
    a = '(i === 0 ? tocLead(s, L) : "")'
    assert s.count(a) == 1
    s = s.replace(a, '(i === 0 && !(c && c.k) ? tocLead(s, L) : "")')
    # 行を指して開いたときは、滑らかに動かさず一気に飛ぶ（節が長いので、動いている間は画面が空に見える）
    a = '(box || cell).scrollIntoView({ block: box ? "start" : "center" });'
    assert s.count(a) == 1
    s = s.replace(a, a.replace('{ block', '{ behavior: "instant", block'))
    # 札は「非公式訳（AI翻訳）」（2026-12-28、ユーザー）
    for a, b in [('訳書（日本語版）の順番', '訳書の順番'), ('the order of the Japanese edition to', 'the order of their edition to'), ('번역판(일본어판)의 순서', '번역판의 순서'), ('非公式訳（韓国語から）', '非公式訳（AI翻訳）'), ('비공식 번역 (한국어에서)', '비공식 번역(AI 번역)'), ('Unofficial translation from Korean', 'Unofficial (AI translation)'),
                 ('色付きの所は非公式訳"', '色付きの所は非公式訳（AI翻訳）"'), ('색 바탕은 비공식 번역"', '색 바탕은 비공식 번역(AI 번역)"'), ('Shaded: unofficial translation"', 'Shaded: unofficial (AI translation)"')]:
        assert a in s, a
        s = s.replace(a, b)
    s = s.replace('の韓国語原文と日本語訳を、段落ごとに', 'の韓国語原文と日本語・英語の訳を、み言の番号ごとに')
    return s


def main():
    A, _ = P.load_all()
    hen, sho = heads()
    (OUT / 'data').mkdir(parents=True, exist_ok=True)
    secs = []
    for k, S in A.items():
        h, c, x = k
        rows = rows_of(k, S)
        cells, nrow = cells_of(k, rows)
        key = f'{h:02d}{c:02d}{x:02d}'
        title = {L: S[L]['title'] for L in P.LANGS}
        H = {L: hen[h].get(L, '') for L in P.LANGS}
        C = {L: sho[(h, c)].get(L, '') for L in P.LANGS}
        hj, hk, he = f'第{KANJI[h]}篇 {H["ja"]}', f'제{h}편 {H["ko"]}'.strip(), f'Book {h}. {H["en"]}'
        cj, ck, ce = f'第{KANJI[c]}章 {C["ja"]}', f'제{c}장 {C["ko"]}'.strip(), f'Chapter {c}. {C["en"]}'
        lab = f'{h}-{c}-{x}'
        secs.append({'key': key, 'label': lab, 'labels': {'ja': lab, 'ko': lab, 'en': lab},
                     'grp': {'ja': f'{hj} ／ {cj}', 'ko': f'{hk} / {ck}', 'en': f'{he} / {ce}'}, 'titles': title,
                     'urls': {'ko': CAFE + str(S['ko']['post']), 'ja': f'../../makotonofubokyou/{h:02d}{c:02d}.html#{x}',
                              'en': f'https://m.cafe.daum.net/ckatkfkdrhdqn/VUG2/{S["en"]["post"]}'},
                     'header': {'ja': [NAME['ja'], hj, cj, f'第{KANJI[x]}節 {title["ja"]}'], 'ko': [NAME['ko'], hk, ck, f'제{x}절 {title["ko"]}'],
                                'en': [NAME['en'], he, ce, f'Section {x}. {title["en"]}']},
                     'n': nrow, 'counts': {L: len(cells[L]) for L in P.LANGS}, 'langs': ['en', 'ja', 'ko'], 'fullAi': False})
        body = json.dumps({'cells': cells}, ensure_ascii=False, separators=(',', ':'))
        (OUT / 'data' / f'{key}.js').write_text(f'window.HD.put("{key}", {body});\n', encoding='utf-8', newline='\n')
    v = datetime.datetime.now().strftime('%Y%m%d%H%M%S')
    (OUT / 'book.js').write_text('window.HOONDOK = ' + json.dumps({'sections': secs, 'v': v}, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8', newline='\n')
    (OUT / 'index.html').write_text(viewer(), encoding='utf-8', newline='\n')
    for L in ('ko', 'en'):
        t = (ROOT / f'taiyaku/heiwakyou/{L}.html').read_text(encoding='utf-8')
        for a, b in [('Pyeong Hwa Gyeong', NAME['en']), ('평화경', NAME['ko']), ('taiyaku/heiwakyou/', 'taiyaku/makotonofubokyou/')]:
            t = t.replace(a, b)
        (OUT / f'{L}.html').write_text(t, encoding='utf-8', newline='\n')
    print(len(secs), '節', sum(s['n'] for s in secs), '行 →', OUT)
    return secs


if __name__ == '__main__':
    main()
