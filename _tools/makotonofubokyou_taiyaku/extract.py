# -*- coding: utf-8 -*-
"""掲示板の記事から本文だけを抜き出し、src/ko.jsonl・src/en.jsonl に固定する（記事があとで変わっても組がずれないように）。
韓国語 W2OB は会員のみの掲示板。ログインした Chrome で落とした cafe-raw/member/W2OB.json から。
英語は公式版の PDF（掲示板 VUG2「3. Chambumo Gyeong」の篇の扉 13本に付いたもの）から。
    python -I -X utf8 extract.py
"""
import html, json, pathlib, re
HERE = pathlib.Path(__file__).resolve().parent
BASE = HERE.parents[2]

def text(h):
    a = h.find('id="article"')
    if a < 0:
        return ''
    s = h[h.rfind('<', 0, a):]
    ends = [j for j in (s.find(m) for m in ('<div id="search_keyword_suggest"', '<div class="view_detail"', '<div class="wrap_scrap"', '<div id="articleMiddleAd"')) if j > 0]
    s = s[:min(ends)] if ends else s
    s = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', s, flags=re.S)
    s = re.sub(r'[\r\n]+', ' ', s)
    s = re.sub(r'<br\s*/?>|</(?:p|div|h\d|li)>', '\n', s)
    s = html.unescape(re.sub(r'<[^>]+>', '', s))
    s = re.sub('[\u200b\ufeff\u2060\xad]', '', s).replace('\xa0', ' ').replace('\u3000', ' ')
    return '\n'.join(x for x in (re.sub(r'[ \t]+', ' ', l).strip() for l in s.split('\n')) if x)

def main():
    out = []
    for r in json.loads((BASE / 'cafe-raw/member/W2OB.json').read_text(encoding='utf-8'))['rows']:
        t = html.unescape(r['title'])
        m = re.search(r'제\s*(\d+)\s*편\s*-\s*제\s*(\d+)\s*장\s*-\s*제?\s*(\d+)\s*절', t)
        if m and r['n'] != 35:     # 35番（11-1-5）は 10-1-5 の貼り間違い（本文が同じ）
            out.append({'post': r['n'], 'key': [int(x) for x in m.groups()], 'title': t.rsplit(' - 3. 참부모경', 1)[0], 'text': text(r['html'])})
    save('ko', out)
    pre = {}
    save('en', [r for book in range(1, 14) for r in pdf(book, pre)])
    (HERE / 'src/en_preface.json').write_text(json.dumps(pre, ensure_ascii=False, indent=1), encoding='utf-8')

def pdf(book, pre):
    """公式の英語版 PDF（掲示板 VUG2 の記事 1〜13＝篇の扉に付いたもの。pdftotext -enc UTF-8 で N.txt に）を節に分ける。1行＝1段落。
    頁の切れ目（空行）で割れた段落はつなぐ。記事のほうは読み取りの乱れ（Cheon II Guk など）があり、5-4-4 が無いので使わない"""
    L, cur = [], None
    gap = False
    for l in (BASE / f'cafe-survey/boards/VUG2-pdf/{book}.txt').read_text(encoding='utf-8').replace('\f', '\n').split('\n'):
        l = re.sub(r'\s+', ' ', l).strip()
        if not l:
            gap = True
            continue
        head = re.match(r'(Chapter|Section|Book) \d+\.|\d{1,3}\. ', l)
        if gap and L and not head and (not re.search(r'[.?!:"”\')\]]$', L[-1]) or l[0].islower() or re.match(r'\d{4}/\d\d/\d\d\)|\d{3}[,)]', l)) and len(L[-1]) > 95:
            L[-1] += ' ' + l
        else:
            L.append(l)
        gap = False
    body = next(i for i, l in enumerate(L) if re.match(r'Chapter 1\.', l) and not re.search(r' \d+$', l) and not re.search(r'Section \d+\.', l))   # 目次の行は後ろに頁が付く
    # 篇の前書き。篇の題の行のあと、第1章の前まで（第5篇は題と同じ行に続く）
    a = max(i for i in range(body) if re.match(r'(Chambumo Gyeong - )?Book \d+[.:] ', L[i]))
    pre[book] = ([re.sub(r'^.*?Annual Mottoes (?=The Holy)', '', L[a])] if len(L[a]) > 200 else []) + L[a + 1:body]
    ch, out = 0, []
    for l in L[body:]:
        m = re.match(r'(Chapter|Section) (\d+)\.\s*(.+)$', l)
        if m and len(l) < 260 and m[1] == 'Chapter':
            ch, cur = int(m[2]), None
        elif m and len(l) < 260:
            cur = {'post': book, 'key': [book, ch, int(m[2])], 'title': l, 'text': l}
            out.append(cur)
        elif cur:
            cur['text'] += '\n' + l
    return out

def save(L, rows):
    rows.sort(key=lambda r: r['key'])
    (HERE / 'src' / f'{L}.jsonl').write_text(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows), encoding='utf-8', newline='\n')
    print(L, len(rows), sum(len(r['text']) for r in rows))

main()
